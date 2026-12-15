import { LAB_DONCHIAN_SPEC, type DonchianSpec } from './labDonchian'

let active: DonchianSpec = { ...LAB_DONCHIAN_SPEC }

/** Live + shadow engine read this (updated after learn/core evolve / cloud pull). */
export function setLabActiveSpec(spec: DonchianSpec): void {
  active = spec
}

export function getLabActiveSpec(): DonchianSpec {
  return active
}
