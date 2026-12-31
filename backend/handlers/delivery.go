package handlers

import (
	"context"
	"monitor-server/notifications"
	"time"
)

func publishFleet(ctx context.Context, samples <-chan []notifications.Observation) {
	var engine notifications.Engine
	var version uint64
	var retry time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case checks := <-samples:
			s, v := notificationStore.Snapshot()
			if v != version {
				engine = notifications.Engine{}
				version = v
				retry = time.Time{}
			}
			now := time.Now()
			if !s.Enabled || now.Before(retry) {
				continue
			}
			for _, notice := range engine.Evaluate(now, s, checks) {
				err := notifications.Publish(ctx, s, notice.Title, notice.Message, notice.Recovery)
				recordDelivery(err)
				if err != nil {
					retry = now.Add(time.Minute)
					break
				}
				engine.Delivered(notice, now)
			}
		}
	}
}
