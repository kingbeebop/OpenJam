package api

import "sync"

// Broker is a tiny in-memory pub/sub for "something changed in this jam"
// notifications. It doesn't carry any payload — subscribers (the SSE
// handler) just tell their client to refetch. That keeps the server side
// trivial and avoids having to keep a client and server model of "what
// changed" in sync.
type Broker struct {
	mu   sync.Mutex
	subs map[string]map[chan struct{}]bool
}

func NewBroker() *Broker {
	return &Broker{subs: make(map[string]map[chan struct{}]bool)}
}

// Subscribe registers a new listener for a jam and returns a channel that
// receives a value every time Publish(jamID) is called, plus an unsubscribe
// function the caller must defer.
func (b *Broker) Subscribe(jamID string) (<-chan struct{}, func()) {
	ch := make(chan struct{}, 1)

	b.mu.Lock()
	if b.subs[jamID] == nil {
		b.subs[jamID] = make(map[chan struct{}]bool)
	}
	b.subs[jamID][ch] = true
	b.mu.Unlock()

	unsubscribe := func() {
		b.mu.Lock()
		delete(b.subs[jamID], ch)
		if len(b.subs[jamID]) == 0 {
			delete(b.subs, jamID)
		}
		b.mu.Unlock()
		close(ch)
	}

	return ch, unsubscribe
}

// Publish wakes up every current subscriber for a jam. Non-blocking: a
// subscriber that's slow to drain its channel just misses a redundant
// wakeup rather than stalling the publisher (the channel is buffered to 1
// and we skip sends that would block).
func (b *Broker) Publish(jamID string) {
	b.mu.Lock()
	defer b.mu.Unlock()

	for ch := range b.subs[jamID] {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
}
