-- Additive only: scoped keys for the AI system, a personal-data-free event feed, an AI request log,
-- and a link from approval requests to the AI worker that proposed them.
CREATE TABLE ai_service_keys (
  id                   bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  key_prefix           text NOT NULL UNIQUE,
  key_hash             text NOT NULL,
  scopes               text[] NOT NULL CHECK (scopes <@ ARRAY['events.read','summary.read','proposals.write']::text[]),
  created_by           uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  last_used_at         timestamptz,
  revoked_at           timestamptz
);
CREATE TABLE ai_request_log (
  id          bigserial PRIMARY KEY,
  key_id      bigint REFERENCES ai_service_keys(id) ON DELETE SET NULL,
  profile_id  bigint REFERENCES workforce_profiles(id) ON DELETE SET NULL,
  method      text NOT NULL,
  path        text NOT NULL,
  status      int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_request_log_created_idx ON ai_request_log (created_at DESC);

ALTER TABLE approval_requests ADD COLUMN ai_profile_id bigint REFERENCES workforce_profiles(id) ON DELETE SET NULL, ADD COLUMN action_key text;

-- Events carry a type and an id only: no names, emails or amounts.
CREATE TABLE domain_events (
  id         bigserial PRIMARY KEY,
  type       text NOT NULL,
  entity_id  bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION emit_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_ARGV[0] = 'invoice.issued' THEN
    IF NEW.status <> 'issued' THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN IF OLD.status = 'issued' THEN RETURN NEW; END IF; END IF;
  END IF;
  IF TG_ARGV[0] = 'task.completed' THEN
    IF NEW.status <> 'done' OR OLD.status = 'done' THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO domain_events (type, entity_id) VALUES (TG_ARGV[0], NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER ev_lead AFTER INSERT ON leads FOR EACH ROW EXECUTE FUNCTION emit_event('lead.created');
CREATE TRIGGER ev_ticket AFTER INSERT ON support_tickets FOR EACH ROW EXECUTE FUNCTION emit_event('ticket.created');
CREATE TRIGGER ev_payment AFTER INSERT ON payments FOR EACH ROW EXECUTE FUNCTION emit_event('payment.recorded');
CREATE TRIGGER ev_invoice AFTER INSERT OR UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION emit_event('invoice.issued');
CREATE TRIGGER ev_task AFTER UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION emit_event('task.completed');
CREATE TRIGGER ev_testimonial AFTER INSERT ON testimonials FOR EACH ROW EXECUTE FUNCTION emit_event('testimonial.submitted');
