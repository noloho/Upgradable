// Store on Supabase's REST API (PostgREST) with the server-only secret key. Tables: docs/server.sql.

import type { PlayerPatch, PlayerRow, ScoreRow, Store } from './core';
import type { SaveData } from '../src/save';

export function restStore(url: string, secretKey: string): Store {
  const base = `${url.replace(/\/+$/, '')}/rest/v1/`;
  const headers: Record<string, string> = { apikey: secretKey, 'Content-Type': 'application/json' };
  if (secretKey.startsWith('eyJ')) headers.Authorization = `Bearer ${secretKey}`; // legacy service_role JWT

  async function req<T>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
    const h: Record<string, string> = { ...headers };
    if (init.prefer) h.Prefer = init.prefer;
    const res = await fetch(base + path, { ...init, headers: h });
    if (!res.ok) throw new Error(`db ${res.status}: ${await res.text()}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  type Row = { id: string; save: SaveData; rev: number; name: string | null; ticket: PlayerRow['ticket']; pending: PlayerRow['pending'] };
  const toPlayer = (r: Row): PlayerRow => ({ id: r.id, save: r.save, rev: r.rev, name: r.name, ticket: r.ticket, pending: r.pending });
  const cols = 'select=id,save,rev,name,ticket,pending';
  const enc = encodeURIComponent;

  return {
    async findPlayer(keyHash) {
      const rows = await req<Row[]>(`players?key_hash=eq.${enc(keyHash)}&${cols}`);
      return rows[0] ? toPlayer(rows[0]) : null;
    },
    async createPlayer(keyHash, save, ip) {
      const rows = await req<Row[]>(`players?${cols}`, {
        method: 'POST',
        prefer: 'return=representation',
        body: JSON.stringify({ key_hash: keyHash, save, created_ip: ip }),
      });
      return toPlayer(rows[0]);
    },
    async playersFromIp(ip, sinceMs) {
      const rows = await req<unknown[]>(`players?created_ip=eq.${enc(ip)}&created_at=gt.${enc(new Date(sinceMs).toISOString())}&select=id&limit=1000`);
      return rows.length;
    },
    async updatePlayer(p, patch: PlayerPatch) {
      const rows = await req<unknown[]>(`players?id=eq.${enc(p.id)}&rev=eq.${p.rev}&select=id`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: JSON.stringify({ ...patch, rev: p.rev + 1, updated_at: new Date().toISOString() }),
      });
      return rows.length === 1;
    },
    async nameTaken(name, exceptId) {
      const rows = await req<unknown[]>(`players?name_key=eq.${enc(name.toLowerCase())}&id=neq.${enc(exceptId)}&select=id&limit=1`);
      return rows.length > 0;
    },
    async insertScores(playerId, name, rows: ScoreRow[]) {
      await req(`scores`, {
        method: 'POST',
        prefer: 'return=minimal',
        body: JSON.stringify(rows.map((r) => ({ ...r, name, player_id: playerId }))),
      });
    },
  };
}
