import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";

import { eventKeys, joinEvent } from "@/lib/events";
import type { EventRow } from "@/types/db";

export function JoinEvent({ event }: { event: EventRow }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");

  const join = useMutation({
    mutationFn: () => joinEvent(event.id, code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: eventKeys.all }),
  });

  const canJoin = (!event.needs_code || code.trim().length > 0) && !join.isPending;

  return (
    <View className="mt-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <Text className="text-base font-semibold text-white">Bu etkinlikte miydin?</Text>
      <Text className="mt-1 text-sm leading-5 text-zinc-400">
        Katılınca diğer katılımcıları görür, etkinlik sohbetine yazabilirsin.
        {event.needs_code ? " Kodu etkinlikte organizatör paylaşıyor." : ""}
      </Text>

      {event.needs_code ? (
        <TextInput
          className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3.5 text-base text-white"
          placeholder="Etkinlik kodu"
          placeholderTextColor="#878791"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          value={code}
          onChangeText={setCode}
          accessibilityLabel="Etkinlik kodu"
        />
      ) : null}

      <Pressable
        onPress={() => join.mutate()}
        disabled={!canJoin}
        className={`mt-3 items-center rounded-xl py-3.5 ${
          canJoin ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
        }`}
        accessibilityRole="button"
      >
        {join.isPending ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text className="font-semibold text-white">Etkinliğe katıl</Text>
        )}
      </Pressable>

      {join.error ? (
        <Text className="mt-3 text-sm text-red-400">{join.error.message}</Text>
      ) : null}
    </View>
  );
}
