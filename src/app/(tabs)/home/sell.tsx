import { Redirect } from "expo-router";

/** Keep old central intake links usable after new submissions closed. */
export default function Sell() {
  return <Redirect href="/home" />;
}
