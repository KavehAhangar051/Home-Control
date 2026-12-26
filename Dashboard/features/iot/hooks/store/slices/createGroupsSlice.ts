import type { StateCreator } from "zustand";
import type { GroupsSlice, IoTStoreState } from "../types";

export const createGroupsSlice: StateCreator<IoTStoreState, [], [], GroupsSlice> = (set) => ({
  groupsOrder: [],
  segmentOrderByGroup: {},
  groupConfigs: {},
  groupsCols: 1,

  setGroupsOrder: (groupsOrder) => {
    set((state) => {
      const next = groupsOrder instanceof Function ? groupsOrder(state.groupsOrder) : groupsOrder;

      return { groupsOrder: next };
    });
  },

  setSegmentOrderByGroup: (segmentOrderByGroup) => {
    set((state) => {
      const next =
        segmentOrderByGroup instanceof Function
          ? segmentOrderByGroup(state.segmentOrderByGroup)
          : segmentOrderByGroup;

      return { segmentOrderByGroup: next };
    });
  },

  setGroupConfigs: (groupConfigs) => {
    set((state) => {
      const next =
        groupConfigs instanceof Function ? groupConfigs(state.groupConfigs) : groupConfigs;

      return { groupConfigs: next };
    });
  },

  setGroupsCols: (groupsCols) => {
    set({ groupsCols });
  },
});
