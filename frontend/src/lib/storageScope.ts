/** Browser storage is namespaced per signed-in user so one account never sees another's history on a shared machine. */
let scope = "";
export const setStorageScope = (identity: string | null) => { scope = identity ? `:${identity}` : ""; };
export const scoped = (key: string) => key + scope;
