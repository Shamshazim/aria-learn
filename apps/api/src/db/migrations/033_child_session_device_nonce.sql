-- 033 — X-05: a child session is bound to the device it was issued on
--
-- X-05's last open criterion: "Session cookie stolen and used from another device: device
-- nonce mismatch → session invalidated, child re-picks their picture (P2H-12), parent not
-- alarmed." X-05 itself took 028, so this takes the next free number.
--
-- The device keeps a random nonce of its own and sends it with every request. A session
-- stores the SHA-256 of the nonce it was issued with; a request carrying the session cookie
-- without that nonce ends the session. The nonce is never stored, only its hash, for the same
-- reason the token is not.
--
-- Nullable: a session issued before this migration, or by a device that could not keep a nonce
-- (storage blocked), is not bound, and stays valid until its own expiry — twelve hours at most.

ALTER TABLE child_session ADD COLUMN IF NOT EXISTS device_nonce_hash TEXT;
