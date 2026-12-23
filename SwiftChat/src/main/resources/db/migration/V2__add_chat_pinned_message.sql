ALTER TABLE public.chat
    ADD COLUMN pinned_message_id bigint;

ALTER TABLE ONLY public.chat
    ADD CONSTRAINT fk_chat_pinned_message FOREIGN KEY (pinned_message_id) REFERENCES public.messages(id);
