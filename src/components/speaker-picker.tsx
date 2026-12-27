import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { Field } from "@/components/form-field";
import { MAX_SPEAKER_NAME, MAX_SPEAKERS } from "@/lib/program";
import { profileKeys, searchProfiles } from "@/lib/profiles";
import { useDebounced } from "@/lib/use-debounced";
import type { SpeakerInput } from "@/types/db";

const MIN_NAME = 2;
const SUGGESTIONS = 4;

type Props = {
  speakers: SpeakerInput[];
  onChange: (speakers: SpeakerInput[]) => void;
  // Yazılıp henüz eklenmemiş ad
  text: string;
  onChangeText: (text: string) => void;
};

// Yazılan ad üyelerde aranır; üye değilse olduğu gibi ad olarak eklenir
export function SpeakerPicker({ speakers, onChange, text, onChangeText }: Props) {
  const typed = text.trim();
  const search = useDebounced(typed.replace(/^@/, ""));

  const found = useQuery({
    queryKey: profileKeys.search(search),
    enabled: search.length >= MIN_NAME,
    queryFn: () => searchProfiles(search),
  });
  const members =
    typed.length < MIN_NAME
      ? []
      : (found.data ?? [])
          .filter((item) => !speakers.some((speaker) => speaker.user_id === item.id))
          .slice(0, SUGGESTIONS);

  function add(speaker: SpeakerInput) {
    onChange([...speakers, speaker]);
    onChangeText("");
  }

  return (
    <View>
      {speakers.length < MAX_SPEAKERS ? (
        <Field
          label="Konuşmacılar"
          placeholder="Üye ara ya da ad yaz"
          autoCorrect={false}
          value={text}
          onChangeText={onChangeText}
          maxLength={MAX_SPEAKER_NAME}
        />
      ) : (
        <Text className="text-sm text-zinc-400">Konuşmacılar</Text>
      )}

      {members.map((item) => {
        const name = item.display_name ?? item.username;
        return (
          <Pressable
            key={item.id}
            onPress={() => add({ user_id: item.id, name })}
            className="mt-2 flex-row items-center gap-3 rounded-xl px-2 py-2 active:bg-zinc-900"
            accessibilityRole="button"
            accessibilityLabel={`${name} konuşmacı olarak ekle`}
          >
            <Avatar name={name} url={item.avatar_url} size="sm" />
            <Text className="flex-1 text-base text-white" numberOfLines={1}>
              {name} <Text className="text-sm text-zinc-500">@{item.username}</Text>
            </Text>
            <Ionicons name="add" size={20} color="#60a5fa" />
          </Pressable>
        );
      })}
      {typed.length >= MIN_NAME && speakers.length < MAX_SPEAKERS ? (
        <Pressable
          onPress={() => add({ user_id: null, name: typed })}
          className="mt-2 flex-row items-center gap-3 rounded-xl px-2 py-2 active:bg-zinc-900"
          accessibilityRole="button"
        >
          <Ionicons name="person-add-outline" size={20} color="#60a5fa" />
          <Text className="flex-1 text-base text-blue-400">{`Üye değil, "${typed}" adıyla ekle`}</Text>
        </Pressable>
      ) : null}

      {speakers.map((speaker, index) => (
        <View
          key={speaker.user_id ?? `${index}-${speaker.name}`}
          className="mt-2 flex-row items-center gap-3 rounded-xl border border-zinc-800 px-3 py-2.5"
        >
          <Text className="flex-1 text-base text-white" numberOfLines={1}>
            {speaker.name}
          </Text>
          <Text className="text-sm text-zinc-500">{speaker.user_id ? "Üye" : "Ad"}</Text>
          <Pressable
            onPress={() => onChange(speakers.filter((_, other) => other !== index))}
            hitSlop={8}
            className="tap"
            accessibilityRole="button"
            accessibilityLabel={`${speaker.name} konuşmacılardan çıkar`}
          >
            <Ionicons name="close" size={18} color="#878791" />
          </Pressable>
        </View>
      ))}

      <Text className="mt-2 text-xs leading-4 text-zinc-500">
        Üye olan konuşmacıya haber gider, etkinliğe de katılmış sayılır. Soruları görür.
      </Text>
    </View>
  );
}
