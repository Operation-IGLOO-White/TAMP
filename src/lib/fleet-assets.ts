import type { TruckPosting } from "@/types/domain";

const BODY_TYPE_ASSET: Record<TruckPosting["bodyType"], string> = {
  BAKKIE: "/fleet/tamp-bakkie.webp",
  PANEL_VAN: "/fleet/tamp-panel-van.webp",
  MINI_TRUCK: "/fleet/tamp-box-truck.webp",
  TAUTLINER: "/fleet/tamp-tautliner.webp",
  FLATBED: "/fleet/tamp-flatbed.webp",
  TIPPER: "/fleet/tamp-tipper.webp",
  TANKER: "/fleet/tamp-tanker.webp",
  REFRIGERATED: "/fleet/tamp-refrigerated.webp",
  SIDE_TIPPER: "/fleet/tamp-side-tipper.webp",
  LOWBED: "/fleet/tamp-lowbed.webp",
  DROPSIDE: "/fleet/tamp-dropside.webp",
  CONTAINER_SKELETAL: "/fleet/tamp-container-skeletal.webp",
  BOX_TRUCK: "/fleet/tamp-box-truck.webp",
  CRANE_TRUCK: "/fleet/tamp-crane-truck.webp",
  CAR_CARRIER: "/fleet/tamp-car-carrier.webp",
  LIVESTOCK_CARRIER: "/fleet/tamp-livestock-carrier.webp",
};

export function fleetVehicleAsset(truck: TruckPosting): string {
  return BODY_TYPE_ASSET[truck.bodyType];
}
