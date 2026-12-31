package handlers

import (
	"database/sql"
	"encoding/json"
	"os"
	"time"

	_ "modernc.org/sqlite"
)

type stat struct {
	Avg, Min, Max float64
	N             int
}
type point struct {
	Time   int64
	Values map[string]stat
}
type history struct{ db *sql.DB }

func openHistory(path string) (*history, error) {
	// The fleet database now holds credentials as well as time series.
	file, e := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return nil, e
	}
	e = file.Chmod(0600)
	file.Close()
	if e != nil {
		return nil, e
	}
	db, e := sql.Open("sqlite", path)
	if e != nil {
		return nil, e
	}
	db.SetMaxOpenConns(1)
	_, e = db.Exec(`PRAGMA journal_mode=WAL;
 PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS series(id TEXT,t INTEGER,v BLOB,PRIMARY KEY(id,t));
 `)
	if e != nil {
		db.Close()
		return nil, e
	}
	h := &history{db}
	if e = h.cleanup(time.Now().Unix()); e != nil {
		db.Close()
		return nil, e
	}
	return h, nil
}
func (h *history) cleanup(now int64) error {
	_, e := h.db.Exec("DELETE FROM series WHERE (id LIKE 'beszel.%' OR id='standalone.local') AND t<?", now-604800)
	return e
}

// Keep pre-migration Local samples outside the active retention window.
func seriesID(id string) string {
	if id == "local" {
		return "standalone.local"
	}
	return id
}

// Keep the first measured sample per UTC minute, including across restarts.
// Retain the original timestamp so dashboards can identify repeated readings.
func (h *history) sample(n machine) error {
	if len(n.Values) == 0 {
		return nil
	}
	v := map[string]stat{}
	for k, x := range n.Values {
		v[k] = stat{x, x, x, 1}
	}
	b, e := json.Marshal(v)
	if e != nil {
		return e
	}
	start := n.Updated / 60 * 60
	_, e = h.db.Exec(`INSERT OR IGNORE INTO series(id,t,v)
  SELECT ?1,?2,?3 WHERE NOT EXISTS
  (SELECT 1 FROM series WHERE id=?1 AND t>=?4 AND t<?5)`, seriesID(n.ID), n.Updated, b, start, start+60)
	return e
}
func (h *history) points(id string, since int64) ([]point, error) {
	rows, e := h.db.Query("SELECT t,v FROM series WHERE id=? AND t>=? ORDER BY t", seriesID(id), since)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []point{}
	for rows.Next() {
		var p point
		var b []byte
		if e = rows.Scan(&p.Time, &b); e != nil {
			return nil, e
		}
		if e = json.Unmarshal(b, &p.Values); e != nil {
			return nil, e
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
