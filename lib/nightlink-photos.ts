import { getDeployStore, getStore } from "@netlify/blobs";
import { isProductionDeploy } from "./nightlink-runtime";

export function photoStore() {
  return isProductionDeploy() ? getStore({ name: "nightlink-photos", consistency: "strong" }) : getDeployStore({ name: "nightlink-photos", consistency: "strong" });
}
