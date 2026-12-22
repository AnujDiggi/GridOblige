import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface AppState {
  sidebarOpen: boolean;
  activeTab: string;
}

const initialState: AppState = {
  sidebarOpen: true,
  activeTab: 'dashboard',
};

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    setSidebarOpen(state, action: PayloadAction<boolean>) {
      state.sidebarOpen = action.payload;
    },
    toggleSidebar(state) {
      state.sidebarOpen = !state.sidebarOpen;
    },
    setActiveTab(state, action: PayloadAction<string>) {
      state.activeTab = action.payload;
    },
  },
});

export const { setSidebarOpen, toggleSidebar, setActiveTab } = appSlice.actions;
export default appSlice.reducer;
