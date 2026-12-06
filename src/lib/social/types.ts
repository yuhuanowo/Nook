export interface PublicUser {
  id: string;
  name: string;
  image: string | null;
}

export interface FriendRow extends PublicUser {
  status: "friend" | "incoming" | "outgoing";
  weekMinutes: number;
  todayMinutes: number;
}

export interface GroupRow {
  id: string;
  name: string;
  inviteCode: string;
  weeklyGoalMinutes: number;
  role: "owner" | "member";
  members: (PublicUser & { weekMinutes: number; role: "owner" | "member" })[];
}

export interface SocialState {
  me: PublicUser & { friendCode: string; weekMinutes: number };
  friends: FriendRow[];
  groups: GroupRow[];
  weekStart: number;
}
