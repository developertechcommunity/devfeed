import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { RowButton, UserRow } from "@/components/user-row";
import { allowAttendee, fetchRemovedAttendees, organizerKeys } from "@/lib/organizers";

// Organizatörün etkinlikten çıkardıkları. Kimse yoksa hiç görünmez.
export function RemovedAttendees({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);

  const removed = useQuery({
    queryKey: organizerKeys.removed(eventId),
    queryFn: () => fetchRemovedAttendees(eventId),
  });
  const allow = useMutation({
    mutationFn: (userId: string) => allowAttendee(eventId, userId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: organizerKeys.removed(eventId) }),
  });

  if (!removed.data?.length) return null;

  return (
    <View className="border-b border-zinc-900">
      <Pressable
        onPress={() => setIsOpen(!isOpen)}
        className="flex-row items-center justify-between px-4 py-3 active:bg-zinc-900"
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <Text className="text-sm text-zinc-400">{`Çıkarılanlar (${removed.data.length})`}</Text>
        <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={16} color="#878791" />
      </Pressable>
      {isOpen
        ? removed.data.map((item) => (
            <UserRow
              key={item.id}
              user={item}
              action={
                <RowButton
                  title="İzin ver"
                  label={`${item.display_name ?? item.username} yeniden katılabilsin`}
                  disabled={allow.isPending}
                  onPress={() => allow.mutate(item.id)}
                />
              }
            />
          ))
        : null}
      {allow.error ? (
        <Text className="px-4 py-2 text-sm text-red-400">İzin verilemedi. Tekrar dene.</Text>
      ) : null}
    </View>
  );
}
