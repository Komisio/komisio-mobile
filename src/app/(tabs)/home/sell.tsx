import { Redirect } from "expo-router";

/** Old intake links must not fetch a request or change the selected store. */
export default function Sell() {
  return <Redirect href="/home" />;
}
