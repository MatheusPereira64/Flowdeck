-- Tempo real: cada alteração nas tabelas principais avisa o canal flowdeck_changes
-- (a API repassa para o navegador via SSE; vale também para mudanças feitas pelo MCP).
CREATE OR REPLACE FUNCTION flowdeck_notify_change() RETURNS trigger AS $$
DECLARE
  rec jsonb;
BEGIN
  rec := to_jsonb(COALESCE(NEW, OLD));
  PERFORM pg_notify('flowdeck_changes', json_build_object(
    't', TG_TABLE_NAME,
    'op', lower(TG_OP),
    'id', COALESCE(rec->>'id', rec->>'card_id', rec->>'key'),
    'b', rec->>'board_id',
    'c', COALESCE(rec->>'card_id', CASE WHEN TG_TABLE_NAME = 'cards' THEN rec->>'id' END),
    'd', rec->>'document_id',
    'cv', rec->>'conversation_id'
  )::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "boards";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "boards" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "columns";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "columns" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "cards";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "cards" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "labels";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "labels" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "card_labels";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "card_labels" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "card_dependencies";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "card_dependencies" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "card_comments";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "card_comments" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "attachments";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "attachments" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "automations";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "automations" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "documents";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "documents" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "drawings";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "drawings" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "plan_trees";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "plan_trees" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "agents";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "agents" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "agent_routines";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "agent_routines" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "chat_conversations";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "chat_conversations" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "chat_messages";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "chat_messages" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS flowdeck_notify ON "pending_actions";
--> statement-breakpoint
CREATE TRIGGER flowdeck_notify AFTER INSERT OR UPDATE OR DELETE ON "pending_actions" FOR EACH ROW EXECUTE FUNCTION flowdeck_notify_change();
