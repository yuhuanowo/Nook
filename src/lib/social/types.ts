export interface PublicUser {
  id: string;
  name: string;
  image: string | null;
}

/** What someone's timer is doing now (fellow group members and friends see it), server time. */
export interface LiveStatus {
  state: "focus" | "break" | "paused" | "idle";
  mode: "pomodoro" | "stopwatch";
  since: number | null;
  endsAt: number | null;
  subject: { name: string; color?: string } | null;
}

export interface FriendRow extends PublicUser {
  status: "friend" | "incoming" | "outgoing";
  weekMinutes: number;
  todayMinutes: number;
  live: LiveStatus | null;
}

/** A member's study, by the viewer's study days (hand-added records don't count towards rankings). */
export interface MemberStudy {
  todayMinutes: number;
  weekMinutes: number;
  monthMinutes: number;
  /** when their first focus of today began (null: none yet) */
  firstStart: number | null;
  live: LiveStatus | null;
}

export interface GroupRow {
  id: string;
  name: string;
  inviteCode: string;
  weeklyGoalMinutes: number;
  role: "owner" | "member";
  /** 出席: a first focus by this time ("HH:MM", the viewer's clock) is on time; null = off */
  attendanceBy: string | null;
  members: (PublicUser & MemberStudy & { role: "owner" | "member" })[];
}

export interface SocialState {
  me: PublicUser & { friendCode: string; weekMinutes: number };
  friends: FriendRow[];
  groups: GroupRow[];
  weekStart: number;
  /** server time now, so live clocks show right on the viewer's */
  serverNow: number;
}
