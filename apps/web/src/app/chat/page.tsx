import type { Metadata } from "next";
import { Chat } from "@/components/chat/Chat";

export const metadata: Metadata = {
  title: "Assistant · Ocean Intelligence",
  description: "Ask questions answered only from our ocean datasets, with sources.",
};

export default function ChatPage() {
  return (
    <main className="h-[calc(100dvh-3.25rem-1px)]">
      <Chat />
    </main>
  );
}
