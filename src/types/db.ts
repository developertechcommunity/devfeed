// Supabase şemasına karşılık gelen tipler.
// Şema değişince elle güncellemek yerine üretmek daha güvenli:
//   npx supabase gen types typescript --project-id <id> > src/types/db.ts

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  github_username: string | null;
  // Ne yaptığı: "Mobil geliştirici" gibi tek satır
  headline: string | null;
  // linkedin.com/in/ adresinden sonraki kısım
  linkedin_username: string | null;
  skills: string[];
  created_at: string;
};

// Listelerde ve arama sonuçlarında gösterilen kısa profil
export type UserSummary = Pick<
  Profile,
  "id" | "username" | "display_name" | "avatar_url"
> & { headline?: string | null; skills?: string[] };

export type EventSkill = { skill: string; people: number };

// path: "post-photos" kovasındaki yolu
export type PostPhoto = { path: string; width: number; height: number };

export type Post = {
  id: string;
  author_id: string;
  content: string;
  code_snippet: string | null;
  code_language: string | null;
  // Boşsa genel akışta, doluysa o etkinliğin sohbetinde
  event_id: string | null;
  is_announcement: boolean;
  edited_at: string | null;
  created_at: string;
};

export type Comment = {
  id: string;
  // İkisinden yalnızca biri dolu
  post_id: string | null;
  blog_post_id: string | null;
  author_id: string;
  content: string;
  created_at: string;
};

// Yorum listesinde yazarın adı da gerekiyor, sorguda profiles ile birlikte geliyor
export type CommentWithAuthor = Comment & {
  author: Pick<Profile, "username" | "display_name" | "avatar_url">;
};

export type Follow = {
  follower_id: string;
  following_id: string;
  created_at: string;
};

export type Like = {
  user_id: string;
  post_id: string;
  created_at: string;
};

export type Community = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_visible: boolean;
  created_at: string;
};

export type EventAttendee = {
  event_id: string;
  user_id: string;
  created_at: string;
};

// get_events fonksiyonunun döndürdüğü düz satır
export type EventRow = {
  id: string;
  community_id: string;
  community_name: string;
  title: string;
  description: string | null;
  venue: string | null;
  starts_at: string;
  attendee_count: number;
  needs_code: boolean;
  joined_by_me: boolean;
  can_manage: boolean;
};

// Gönderi listesi döndüren bütün fonksiyonların düz satırı
export type FeedRow = {
  id: string;
  content: string;
  code_snippet: string | null;
  code_language: string | null;
  created_at: string;
  author_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  event_id: string | null;
  event_title: string | null;
  is_announcement: boolean;
  edited_at: string | null;
  photos: PostPhoto[];
  // Bu gönderiyi kaydettiğim an, kaydetmediysem boş
  saved_at: string | null;
};

export type BlogList = "published" | "saved" | "drafts";

// get_blog_posts: topluluğun blog yazısı
export type BlogRow = {
  id: string;
  community_id: string;
  community_name: string;
  title: string;
  summary: string;
  // Yalnızca tek yazı istenince dolu
  body: string | null;
  cover: PostPhoto | null;
  // Taslakta boş
  published_at: string | null;
  edited_at: string | null;
  // Bu üçü yalnızca topluluğun organizatörüne geliyor
  updated_at: string | null;
  writer_name: string | null;
  editor_name: string | null;
  can_manage: boolean;
  // Oturumu olmayana hep 0
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  saved_at: string | null;
};

export type BlogDraft = Pick<BlogRow, "title" | "cover"> & { communityId: string; body: string };

// user_id boşsa konuşmacı üye değil, yalnızca adı yazılmış
export type Speaker = {
  user_id: string | null;
  username: string | null;
  name: string;
  avatar_url: string | null;
};
export type SpeakerInput = Pick<Speaker, "user_id" | "name">;

export type SessionRow = {
  id: string;
  event_id: string;
  event_title: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  speakers: Speaker[];
  // Yanıt bekleyen sorular; etkinliğe katılmamış olana 0
  question_count: number;
};

export type QuestionRow = {
  id: string;
  author_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  content: string;
  created_at: string;
  is_answered: boolean;
  vote_count: number;
  voted_by_me: boolean;
};

// Bir kişiye yazılabilir mi; değilse nedeni
export type MessageStatus = "ok" | "not_found" | "suspended" | "my_off" | "no_tie" | "off";
export type SendStatus = Exclude<MessageStatus, "ok"> | "sent" | "too_fast" | "too_many_new";

export type MessageRow = {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

// get_conversations: user_id karşıdaki kişi
export type ConversationRow = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  last_message: string;
  last_is_mine: boolean;
  last_message_at: string;
  is_unread: boolean;
};

export type ReportKind = "post" | "comment" | "user" | "message" | "question" | "listing";
// get_organizers
export type OrganizerRow = UserSummary & { is_owner: boolean };

export type ReportReason = "spam" | "harassment" | "inappropriate" | "other";
export type ReportAction = "dismiss" | "remove" | "suspend";

// get_open_reports: aynı içerik için gelen şikâyetler tek satırda toplanıyor
export type ReportRow = {
  target_kind: ReportKind;
  target_id: string;
  post_id: string | null;
  blog_post_id: string | null;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  // Boşsa genel akıştan ya da bir kişi hakkında
  event_title: string | null;
  report_count: number;
  reasons: ReportReason[];
  notes: string[];
  snapshot: string | null;
  last_report_at: string;
  can_suspend: boolean;
  photos: PostPhoto[];
};

export type ListingGroup = "job" | "internship" | "project";
export type ListingKind =
  | "job_offer"
  | "job_seek"
  | "internship_offer"
  | "internship_seek"
  | "project";

export type ListingRow = {
  id: string;
  author_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  headline: string | null;
  kind: ListingKind;
  title: string;
  body: string;
  place: string | null;
  skills: string[];
  url: string | null;
  created_at: string;
  edited_at: string | null;
  // Bu tarihten sonra yalnızca sahibi görür
  open_until: string;
  is_open: boolean;
};

export type MyFeedback = { rating: number; comment: string | null };

// Kimin yazdığı hiç gelmiyor. Az değerlendirmede ratings ve average boş.
export type FeedbackResults = {
  total: number;
  average: number | null;
  ratings: number[] | null;
  comments: { id: string; rating: number; comment: string }[];
};

// notification_rows görünümünün satırı
export type NotificationRow = {
  id: string;
  kind:
    | "comment"
    | "like"
    | "follow"
    | "event_post"
    | "announcement"
    | "report"
    | "message"
    | "organizer"
    | "speaker"
    | "question"
    | "blog_comment";
  created_at: string;
  is_read: boolean;
  actor_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  post_id: string | null;
  event_id: string | null;
  event_title: string | null;
  session_id: string | null;
  blog_post_id: string | null;
  excerpt: string | null;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Partial<Profile> & Pick<Profile, "id" | "username">;
        Update: Partial<Profile>;
        Relationships: [];
      };
      posts: {
        Row: Post;
        Insert: Partial<Post> & Pick<Post, "author_id" | "content">;
        Update: Partial<Post>;
        Relationships: [];
      };
      follows: {
        Row: Follow;
        Insert: Pick<Follow, "follower_id" | "following_id">;
        Update: Partial<Follow>;
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey";
            columns: ["follower_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follows_following_id_fkey";
            columns: ["following_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      likes: {
        Row: Like;
        Insert: Pick<Like, "user_id" | "post_id">;
        Update: Partial<Like>;
        Relationships: [];
      };
      communities: {
        Row: Community;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      blocks: {
        Row: { blocker_id: string; blocked_id: string; created_at: string };
        Insert: { blocker_id: string; blocked_id: string };
        Update: never;
        Relationships: [];
      };
      suspensions: {
        Row: { user_id: string; created_by: string | null; created_at: string };
        // Yazma resolve_report üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      event_sessions: {
        Row: { id: string; event_id: string };
        // Yazma save_session üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      session_speakers: {
        Row: { id: string; session_id: string; user_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      session_questions: {
        Row: { id: string; session_id: string; author_id: string };
        // Yazma ask_question üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      event_feedback: {
        Row: MyFeedback & { id: string; event_id: string; user_id: string; created_at: string };
        // Yazma save_event_feedback üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      question_votes: {
        Row: { question_id: string; user_id: string };
        Insert: { question_id: string; user_id: string };
        Update: never;
        Relationships: [];
      };
      saved_posts: {
        Row: { post_id: string; user_id: string; created_at: string };
        Insert: { post_id: string; user_id: string };
        Update: never;
        Relationships: [];
      };
      blog_likes: {
        Row: { user_id: string; blog_post_id: string; created_at: string };
        Insert: { user_id: string; blog_post_id: string };
        Update: never;
        Relationships: [];
      };
      blog_saves: {
        Row: { user_id: string; blog_post_id: string; created_at: string };
        Insert: { user_id: string; blog_post_id: string };
        Update: never;
        Relationships: [];
      };
      message_settings: {
        Row: { user_id: string; is_open: boolean };
        // Yazma set_messages_open üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      messages: {
        Row: MessageRow & { conversation_id: string; recipient_id: string };
        // Yazma send_message üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      community_members: {
        Row: {
          community_id: string;
          user_id: string;
          role: "member" | "organizer";
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          community_id: string;
          title: string;
          description: string | null;
          venue: string | null;
          starts_at: string;
          created_at: string;
        };
        // Yazma save_event üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [];
      };
      event_codes: {
        Row: { event_id: string; code: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      event_attendees: {
        Row: EventAttendee;
        // Katılma join_event üzerinden yapılıyor
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "event_attendees_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: Comment;
        Insert: Partial<Comment> & Pick<Comment, "author_id" | "content">;
        Update: Partial<Comment>;
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      notification_rows: {
        Row: NotificationRow;
        Relationships: [];
      };
    };
    Functions: {
      get_blog_posts: {
        Args: { p_id?: string; p_list?: BlogList; p_limit?: number; p_before?: string | null };
        Returns: BlogRow[];
      };
      save_blog_post: {
        Args: {
          p_id: string | null;
          p_community_id: string;
          p_title: string;
          p_body: string;
          p_cover: PostPhoto | null;
          p_is_published: boolean;
          p_known_at: string | null;
        };
        Returns: {
          status: "saved" | "conflict";
          id: string;
          updated_at: string;
          old_cover: string | null;
        }[];
      };
      delete_blog_post: { Args: { p_id: string }; Returns: string | null };
      get_event_sessions: {
        Args: { p_event_id?: string; p_session_id?: string };
        Returns: SessionRow[];
      };
      save_session: {
        Args: {
          p_session_id: string | null;
          p_event_id: string;
          p_title: string;
          p_description: string | null;
          p_starts_at: string;
          p_ends_at: string | null;
          p_speakers: ({ user_id: string } | { name: string })[];
        };
        Returns: { status: "saved" | "removed_member"; session_id: string | null }[];
      };
      get_session_questions: { Args: { p_session_id: string }; Returns: QuestionRow[] };
      ask_question: {
        Args: { p_session_id: string; p_content: string };
        Returns: "asked" | "suspended" | "too_many" | "too_fast";
      };
      save_event_feedback: {
        Args: { p_event_id: string; p_rating: number; p_comment: string | null };
        Returns: "saved" | "not_attendee" | "not_started" | "suspended";
      };
      get_event_feedback: { Args: { p_event_id: string }; Returns: FeedbackResults[] };
      remove_feedback_comment: { Args: { p_feedback_id: string }; Returns: undefined };
      get_listings: {
        Args: {
          p_id?: string | null;
          p_group?: ListingGroup | null;
          p_query?: string | null;
          p_mine?: boolean;
          p_limit?: number;
          p_before?: string | null;
        };
        Returns: ListingRow[];
      };
      save_listing: {
        Args: {
          p_id: string | null;
          p_kind: ListingKind;
          p_title: string;
          p_body: string;
          p_place: string | null;
          p_skills: string[];
          p_url: string | null;
        };
        Returns: { status: "saved" | "suspended" | "too_many" | "too_fast"; id: string | null }[];
      };
      set_listing_open: {
        Args: { p_id: string; p_open: boolean };
        Returns: "done" | "suspended" | "too_many";
      };
      delete_listing: { Args: { p_id: string }; Returns: undefined };
      my_event_content: { Args: { p_event_id: string; p_delete?: boolean }; Returns: number };
      set_question_answered: {
        Args: { p_question_id: string; p_on: boolean };
        Returns: undefined;
      };
      get_saved_posts: {
        Args: { p_limit?: number; p_before?: string | null };
        Returns: FeedRow[];
      };
      get_organizers: { Args: { p_community_id: string }; Returns: OrganizerRow[] };
      set_organizer: {
        Args: { p_community_id: string; p_user_id: string; p_on: boolean };
        Returns: "done" | "suspended";
      };
      remove_attendee: {
        Args: { p_event_id: string; p_user_id: string };
        Returns: "done" | "organizer";
      };
      get_removed_attendees: { Args: { p_event_id: string }; Returns: UserSummary[] };
      allow_attendee: {
        Args: { p_event_id: string; p_user_id: string };
        Returns: undefined;
      };
      get_suspended_users: { Args: Record<string, never>; Returns: UserSummary[] };
      send_message: {
        Args: { p_user_id: string; p_content: string };
        Returns: SendStatus;
      };
      get_messages: {
        Args: { p_user_id: string; p_limit?: number; p_before?: string | null };
        Returns: MessageRow[];
      };
      get_conversations: {
        Args: { p_limit?: number; p_before?: string | null };
        Returns: ConversationRow[];
      };
      unread_conversation_count: { Args: Record<string, never>; Returns: number };
      get_conversation: {
        Args: { p_user_id: string };
        Returns: { status: MessageStatus; last_message_at: string | null }[];
      };
      mark_conversation_read: {
        Args: { p_user_id: string; p_until: string };
        Returns: undefined;
      };
      clear_conversation: { Args: { p_user_id: string }; Returns: undefined };
      set_messages_open: { Args: { p_on: boolean }; Returns: undefined };
      create_post: {
        Args: {
          p_content: string;
          p_code_snippet: string | null;
          p_code_language: string | null;
          p_event_id: string | null;
          p_is_announcement: boolean;
          p_photos: PostPhoto[];
        };
        Returns: string;
      };
      get_photo_trash: { Args: Record<string, never>; Returns: string[] };
      get_my_photo_paths: { Args: Record<string, never>; Returns: string[] };
      empty_photo_trash: { Args: { p_paths: string[] }; Returns: undefined };
      get_event_attendees: {
        Args: {
          p_event_id: string;
          p_query?: string | null;
          p_skill?: string | null;
          p_limit?: number;
          p_after?: string | null;
        };
        Returns: (UserSummary & { joined_at: string })[];
      };
      get_event_skills: { Args: { p_event_id: string }; Returns: EventSkill[] };
      join_by_code: {
        Args: { p_code: string };
        Returns: {
          status: "joined" | "wrong_code" | "too_many" | "removed";
          event_id: string | null;
        }[];
      };
      username_taken: {
        Args: { p_username: string };
        Returns: boolean;
      };
      get_feed: {
        Args: { p_limit?: number; p_before?: string | null };
        Returns: FeedRow[];
      };
      get_following_feed: {
        Args: { p_limit?: number; p_before?: string | null };
        Returns: FeedRow[];
      };
      get_event_posts: {
        Args: { p_event_id: string; p_limit?: number; p_before?: string | null };
        Returns: FeedRow[];
      };
      get_event_announcements: {
        Args: { p_event_id: string };
        Returns: FeedRow[];
      };
      set_announcement: {
        Args: { p_post_id: string; p_on: boolean };
        Returns: undefined;
      };
      get_blocked_users: {
        Args: Record<string, never>;
        Returns: UserSummary[];
      };
      report_content: {
        Args: {
          p_kind: ReportKind;
          p_target_id: string;
          p_reason: ReportReason;
          p_note: string | null;
        };
        Returns: undefined;
      };
      get_open_reports: {
        Args: Record<string, never>;
        Returns: ReportRow[];
      };
      open_report_count: {
        Args: Record<string, never>;
        Returns: number | null;
      };
      resolve_report: {
        Args: { p_kind: ReportKind; p_target_id: string; p_action: ReportAction };
        Returns: undefined;
      };
      delete_my_account: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      mark_notifications_read: {
        Args: { p_until: string };
        Returns: undefined;
      };
      get_events: {
        Args: { p_event_id?: string | null };
        Returns: EventRow[];
      };
      join_event: {
        Args: { p_event_id: string; p_code?: string | null };
        Returns: "joined" | "wrong_code" | "too_many" | "not_found" | "removed";
      };
      save_event: {
        Args: {
          p_event_id: string | null;
          p_community_id: string;
          p_title: string;
          p_description: string | null;
          p_venue: string | null;
          p_starts_at: string;
          p_code: string | null;
        };
        Returns: string;
      };
      search_posts: {
        Args: { p_query: string; p_limit?: number; p_before?: string | null };
        Returns: FeedRow[];
      };
      search_profiles: {
        Args: { p_query: string; p_limit?: number };
        Returns: UserSummary[];
      };
      get_posts: {
        Args: {
          p_author_id?: string | null;
          p_post_id?: string | null;
          p_limit?: number;
          p_before?: string | null;
        };
        Returns: FeedRow[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
