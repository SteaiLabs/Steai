const root = ["auth"] as const;

export const authKeys = {
  all: root,
  currentUser: () => [...root, "current-user"] as const
};
