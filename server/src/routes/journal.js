import { Router } from "express";
import { z } from "zod";
import { one, query } from "../db/pool.js";
import { requireAuth } from "../lib/auth.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { forbidden, notFound } from "../lib/errors.js";
import { track } from "../services/activity.js";

// Private by design: entries are encrypted at rest and never exposed to the admin dashboard.
export const journalRouter = Router();
journalRouter.use(requireAuth);

const MOODS = ["happy", "good", "neutral", "sad", "stressed"];
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const editableUntil = (createdAt) => new Date(new Date(createdAt).getTime() + EDIT_WINDOW_MS);

const view = (row) => ({
  id: row.id,
  mood: row.mood,
  body: decrypt(row.body_enc),
  reflection: row.reflection_enc ? JSON.parse(decrypt(row.reflection_enc)) : null,
  created_at: row.created_at,
  updated_at: row.updated_at ?? null,
  editable_until: editableUntil(row.created_at).toISOString(),
  editable: editableUntil(row.created_at) > new Date()
});

journalRouter.get("/", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  // Search runs after decryption, so scan a bounded window of recent entries.
  const { rows } = await query(
    "SELECT * FROM journal_entries WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2",
    [req.user.id, q ? 500 : 100]
  );
  let entries = rows.map(view);
  if (q) entries = entries.filter((e) => e.body.toLowerCase().includes(q)).slice(0, 100);
  res.json({ entries });
});

journalRouter.post("/", async (req, res) => {
  const { body, mood } = z
    .object({ body: z.string().trim().min(1, "Write something first.").max(20000), mood: z.enum(MOODS).optional() })
    .parse(req.body);
  const row = await one("INSERT INTO journal_entries (user_id, mood, body_enc) VALUES ($1, $2, $3) RETURNING *", [
    req.user.id,
    mood ?? null,
    encrypt(body)
  ]);
  // No mood, no text: the journal stays private, even from admins.
  track(req.user.id, "journal.entry_created");
  res.status(201).json({ entry: view(row) });
});

// Entries can be changed for 24 hours after they're written. Editing clears the old AI reflection.
journalRouter.patch("/:id", async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw notFound("Entry not found.");
  const b = z
    .object({ body: z.string().trim().min(1, "Write something first.").max(20000).optional(), mood: z.enum(MOODS).nullable().optional() })
    .strict()
    .parse(req.body ?? {});
  const row = await one("SELECT * FROM journal_entries WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
  if (!row) throw notFound("Entry not found.");
  if (editableUntil(row.created_at) <= new Date()) throw forbidden("Entries can only be edited for 24 hours after you write them.");
  const updated = await one(
    `UPDATE journal_entries SET body_enc = $3, mood = $4, reflection_enc = CASE WHEN $5 THEN NULL ELSE reflection_enc END, updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING *`,
    [row.id, req.user.id, b.body !== undefined ? encrypt(b.body) : row.body_enc, b.mood !== undefined ? b.mood : row.mood, b.body !== undefined]
  );
  track(req.user.id, "journal.entry_edited");
  res.json({ entry: view(updated) });
});

journalRouter.delete("/:id", async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw notFound("Entry not found.");
  const r = await query("DELETE FROM journal_entries WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
  if (!r.rowCount) throw notFound("Entry not found.");
  res.status(204).end();
});
