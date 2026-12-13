package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	_ "modernc.org/sqlite"
	"monitor-server/agent"
	"os"
	"time"
)

type stat struct {
	Avg, Min, Max float64
	N             int
}
type point struct {
	Time   int64
	Values map[string]stat
}
type session struct {
	agent.Socket
	First, Last int64
}
type history struct {
	db      *sql.DB
	minutes map[string]point
	live    map[string]map[agent.Socket]int64
}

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
 CREATE TABLE IF NOT EXISTS sessions(id TEXT,start INTEGER,finish INTEGER,socket TEXT);
 CREATE INDEX IF NOT EXISTS recent ON sessions(id,finish);
 CREATE TABLE IF NOT EXISTS inventory(id TEXT PRIMARY KEY,generation INTEGER,active INTEGER);
 `)
	if e != nil {
		db.Close()
		return nil, e
	}
	h := &history{db, map[string]point{}, map[string]map[agent.Socket]int64{}}
	if e = h.cleanup(time.Now().Unix()); e != nil {
		db.Close()
		return nil, e
	}
	return h, nil
}
func (h *history) cleanup(now int64) error {
	if _, e := h.db.Exec("DELETE FROM series WHERE t<?", now-604800); e != nil {
		return e
	}
	_, e := h.db.Exec("DELETE FROM sessions WHERE finish<?", now-86400)
	return e
}
func (h *history) sample(id string, now int64, values map[string]float64, sockets []agent.Socket) error {
	t := now - now%60
	p := h.minutes[id]
	if p.Time != t || p.Values == nil {
		p = point{t, map[string]stat{}}
		var b []byte
		err := h.db.QueryRow("SELECT v FROM series WHERE id=? AND t=?", id, t).Scan(&b)
		if err == nil {
			if err = json.Unmarshal(b, &p.Values); err != nil {
				return err
			}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
	}
	for k, v := range values {
		a := p.Values[k]
		if a.N == 0 {
			a.Min = v
			a.Max = v
		}
		a.N++
		a.Avg += (v - a.Avg) / float64(a.N)
		a.Min = math.Min(v, a.Min)
		a.Max = math.Max(v, a.Max)
		p.Values[k] = a
	}
	b, e := json.Marshal(p.Values)
	if e != nil {
		return e
	}
	tx, e := h.db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if _, e = tx.Exec("INSERT OR REPLACE INTO series VALUES(?,?,?)", id, t, b); e != nil {
		return e
	}
	current := map[agent.Socket]int64{}
	if sockets != nil {
		for _, s := range sockets {
			if row, ok := h.live[id][s]; ok {
				current[s] = row
				continue
			}
			if _, ok := current[s]; ok {
				continue
			}
			buf, _ := json.Marshal(s)
			res, err := tx.Exec("INSERT INTO sessions VALUES(?,?,?,?)", id, now, now, string(buf))
			if err != nil {
				return err
			}
			current[s], err = res.LastInsertId()
			if err != nil {
				return err
			}
		}
		for s, row := range h.live[id] {
			if _, ok := current[s]; !ok {
				if _, e = tx.Exec("UPDATE sessions SET finish=? WHERE rowid=?", now, row); e != nil {
					return e
				}
			}
		}
		if t != h.minutes[id].Time {
			for _, row := range current {
				if _, e = tx.Exec("UPDATE sessions SET finish=? WHERE id=? AND rowid=?", now, id, row); e != nil {
					return e
				}
			}
		}
	}
	if e = tx.Commit(); e != nil {
		return e
	}
	h.minutes[id] = p
	if sockets != nil {
		h.live[id] = current
	}
	return nil
}
func (h *history) points(id string, since int64) ([]point, error) {
	rows, e := h.db.Query("SELECT t,v FROM series WHERE id=? AND t>=? ORDER BY t", id, since)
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
func (h *history) sessions(id string, offset int, q string) ([]session, error) {
	since := time.Now().Unix() - 86400
	rows, e := h.db.Query("SELECT max(start,?),finish,socket FROM sessions WHERE id=? AND finish>=? AND instr(lower(socket),lower(?))>0 ORDER BY finish DESC,rowid DESC LIMIT 100 OFFSET ?", since, id, since, q, offset)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []session{}
	for rows.Next() {
		var s session
		var b []byte
		if e = rows.Scan(&s.First, &s.Last, &b); e != nil {
			return nil, e
		}
		if e = json.Unmarshal(b, &s.Socket); e != nil {
			return nil, e
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
