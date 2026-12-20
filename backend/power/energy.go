package power

import (
	"database/sql"
	"math"
	"time"
)

// Bangkok has no daylight saving transitions during the metering period.
var bangkok = time.FixedZone("Asia/Bangkok", 7*60*60)

type point struct {
	Time  int64   `json:"time"` // Unix milliseconds
	Watts float64 `json:"watts"`
	Gap   bool    `json:"gap,omitempty"`
}

type total struct {
	KWh      float64 `json:"kwh"`
	Seconds  float64 `json:"seconds"`
	Coverage float64 `json:"coverage"`
}

type summary struct {
	Today     total    `json:"today"`
	Month     total    `json:"month"`
	Cost      *float64 `json:"cost,omitempty"`
	Projected *float64 `json:"projected,omitempty"`
}

func boundaries(t time.Time) (time.Time, time.Time) {
	y, m, d := t.In(bangkok).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, bangkok), time.Date(y, m, 1, 0, 0, 0, 0, bangkok)
}

// Hold the preceding measured value until the next valid observation. Minute
// boundaries also split Bangkok midnight and month-end into different buckets.
func accumulate(db *sql.DB, c config, prev, next point) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	start, finish := time.UnixMilli(prev.Time), time.UnixMilli(next.Time)
	for start.Before(finish) {
		minute := start.Truncate(time.Minute)
		end := minute.Add(time.Minute)
		if end.After(finish) {
			end = finish
		}
		elapsed := end.Sub(start).Seconds()
		day, month := boundaries(start)
		for kind, bucket := range map[string]time.Time{"minute": minute, "day": day, "month": month} {
			_, err = tx.Exec(`INSERT INTO power_energy(node,device,period,start,wh,seconds)
    VALUES(?,?,?,?,?,?) ON CONFLICT(node,device,period,start) DO UPDATE SET
    wh=wh+excluded.wh, seconds=seconds+excluded.seconds`,
				c.Node, c.Device, kind, bucket.Unix(), prev.Watts*elapsed/3600, elapsed)
			if err != nil {
				return err
			}
		}
		start = end
	}
	if prev.Time/60000 != next.Time/60000 || prev.Gap {
		if _, err = tx.Exec("DELETE FROM power_energy WHERE period='minute' AND start<?", finish.Add(-24*time.Hour).Unix()); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func totals(db *sql.DB, c config, now time.Time) (summary, error) {
	var s summary
	day, month := boundaries(now)
	rows, err := db.Query(`SELECT period,wh,seconds FROM power_energy WHERE node=? AND device=?
 AND ((period='day' AND start=?) OR (period='month' AND start=?))`,
		c.Node, c.Device, day.Unix(), month.Unix())
	if err != nil {
		return s, err
	}
	defer rows.Close()
	for rows.Next() {
		var period string
		var wh, seconds float64
		if err = rows.Scan(&period, &wh, &seconds); err != nil {
			return s, err
		}
		dest, start := &s.Today, day
		if period == "month" {
			dest, start = &s.Month, month
		}
		dest.KWh = wh / 1000
		dest.Seconds = seconds
		if elapsed := now.Sub(start).Seconds(); elapsed > 0 {
			dest.Coverage = math.Min(100, seconds*100/elapsed)
		}
	}
	if c.Rate != nil && s.Month.Seconds > 0 {
		cost := s.Month.KWh * *c.Rate
		remaining := month.AddDate(0, 1, 0).Sub(now).Seconds()
		projected := cost + cost/s.Month.Seconds*remaining
		s.Cost, s.Projected = &cost, &projected
	}
	return s, rows.Err()
}

func history(db *sql.DB, c config, now time.Time) ([]point, error) {
	rows, err := db.Query(`SELECT start,wh*3600/seconds FROM power_energy
 WHERE node=? AND device=? AND period='minute' AND start>=? AND start<=? ORDER BY start`,
		c.Node, c.Device, now.Add(-24*time.Hour).Unix(), now.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	points := []point{}
	for rows.Next() {
		var p point
		if err = rows.Scan(&p.Time, &p.Watts); err != nil {
			return nil, err
		}
		p.Time *= 1000
		points = append(points, p)
	}
	return points, rows.Err()
}
