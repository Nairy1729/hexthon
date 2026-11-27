"use client";

import { createContext, useContext, useState } from "react";
import { useStore } from "zustand";
import {
  createWorkspaceStore,
  type WorkspaceInit,
  type WorkspaceState,
  type WorkspaceStore,
} from "@/lib/stores/workspace";

const WorkspaceStoreContext = createContext<WorkspaceStore | null>(null);

export function WorkspaceStoreProvider({
  init,
  children,
}: {
  init: WorkspaceInit;
  children: React.ReactNode;
}) {
  const [store] = useState(() => createWorkspaceStore(init));
  return (
    <WorkspaceStoreContext.Provider value={store}>
      {children}
    </WorkspaceStoreContext.Provider>
  );
}

export function useWorkspaceStoreApi(): WorkspaceStore {
  const store = useContext(WorkspaceStoreContext);
  if (!store) {
    throw new Error("useWorkspaceStore must be used inside WorkspaceStoreProvider");
  }
  return store;
}

export function useWorkspaceStore<T>(selector: (state: WorkspaceState) => T): T {
  return useStore(useWorkspaceStoreApi(), selector);
}
