import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { ReportButton } from "@/components/report-button";
import { confirmDelete } from "@/lib/confirm";
import { deleteMessage } from "@/lib/messages";
import { clockTime, dayTitle } from "@/lib/time";
import type { MessageRow } from "@/types/db";

type Props = {
  message: MessageRow;
  // Karşıdaki kişi
  userId: string;
  name: string;
  // Önceki mesaj başka bir gündeyse üstünde gün yazar
  showDay: boolean;
  onDeleted: () => void;
};

export function MessageItem({ message, userId, name, showDay, onDeleted }: Props) {
  const isMine = message.sender_id !== userId;

  const remove = useMutation({
    mutationFn: () => deleteMessage(message.id),
    onSuccess: onDeleted,
  });

  return (
    <View className="px-4 py-1.5">
      {showDay ? (
        <Text className="mb-3 mt-2 text-center text-xs text-zinc-500">
          {dayTitle(message.created_at)}
        </Text>
      ) : null}

      <View className={`max-w-[85%] ${isMine ? "self-end" : "self-start"}`}>
        <View
          className={`rounded-2xl px-3.5 py-2.5 ${
            isMine ? "self-end bg-blue-600" : "self-start border border-zinc-800 bg-zinc-900"
          }`}
        >
          <Text
            className={`text-[15px] leading-6 ${isMine ? "text-white" : "text-zinc-200"}`}
            selectable
          >
            {message.content}
          </Text>
        </View>

        <View className={`mt-1 flex-row items-center gap-3 ${isMine ? "self-end" : "self-start"}`}>
          <Text className="text-xs text-zinc-500">
            {`${isMine ? "Sen" : name} · ${clockTime(message.created_at)}`}
          </Text>
          {isMine ? (
            <Pressable
              onPress={() =>
                confirmDelete("Bu mesaj ikinizden de silinsin mi?", () => remove.mutate())
              }
              disabled={remove.isPending}
              hitSlop={10}
              className="tap"
              accessibilityRole="button"
              accessibilityLabel="Mesajı sil"
            >
              <Ionicons name="trash-outline" size={14} color="#878791" />
            </Pressable>
          ) : (
            <ReportButton kind="message" targetId={message.id} userId={userId} name={name} />
          )}
        </View>
        {remove.error ? (
          <Text className="mt-1 text-sm text-red-400">Mesaj silinemedi. Tekrar dene.</Text>
        ) : null}
      </View>
    </View>
  );
}
