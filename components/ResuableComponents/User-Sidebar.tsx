// The personal account's navigation now lives in components/Account/AccountShell.tsx
// (side card on desktop, tab bar on mobile), which every personal account page
// renders. DashboardLayout still renders <UserSidebar /> for personal users, so
// this renders nothing to avoid showing two navigations.
//
// Once DashboardLayout stops rendering it (and drops its `md:ml-56` offset for
// personal users), this file can be deleted.

const UserSidebar = () => null;

export default UserSidebar;
