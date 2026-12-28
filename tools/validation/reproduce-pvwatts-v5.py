# SPDX-FileCopyrightText: 2026 Kilovista contributors
# SPDX-License-Identifier: Apache-2.0

"""Calculate the stage and full-chain observations with pvlib."""

from datetime import datetime
import json
from pathlib import Path

import numpy as np
from pvlib import inverter, irradiance, pvsystem, spa, temperature


def chain(case, profile):
    p = case["parameters"]
    samples = case["samples"]
    times = np.array([datetime.fromisoformat(s["startUtc"]).timestamp()
                      + s["durationSeconds"] / 2 for s in samples])
    position = spa.solar_position(times, p["lat"], p["lon"], p["elevation"],
                                  p["pressure"], 12, profile["deltaTSeconds"],
                                  0.5667, numthreads=1)
    zenith, azimuth = position[1], position[4]
    weather = {key: np.array([s["weather"][key] for s in samples])
               for key in ("beam", "diffuse", "gh", "tamb", "wspd")}
    tilt = p["tilt"]
    projection = irradiance.aoi_projection(tilt, p["azimuth"], zenith, azimuth)
    beam = np.where(zenith < 90, weather["beam"] * np.clip(projection, 0, 1), 0.0)
    poa = (beam + irradiance.isotropic(tilt, weather["diffuse"])
           + irradiance.get_ground_diffuse(tilt, weather["gh"], albedo=profile["albedo"]))
    mapping = profile["windMapping"]
    wind = weather["wspd"] * (mapping["targetHeightM"] / mapping["sourceHeightM"]) ** mapping["exponent"]
    cell = temperature.faiman(poa, weather["tamb"], wind, u0=profile["u0"], u1=profile["u1"])
    rating = p["system_capacity"] * 1000
    dc = np.maximum(pvsystem.pvwatts_dc(poa, cell, rating, profile["gammaPerC"],
                                        k=None, cap_adjustment=False), 0)
    ac = inverter.pvwatts(dc, rating / p["dc_ac_ratio"] / profile["etaNom"],
                          eta_inv_nom=profile["etaNom"], eta_inv_ref=0.9637)
    for i, sample in enumerate(samples):
        sample["expected"] = dict(poa=poa[i], tcell=cell[i], dc=dc[i], ac=ac[i])
    for key in ("dc", "ac"):
        case["energyWh"][key + "EnergyWh"] = sum(
            float(s["expected"][key]) * (s["durationSeconds"] / 3600) for s in samples)


def main():
    source = Path(__file__).resolve().parents[2] / "validation/cases/pv/1.0.0"
    fixture = json.loads((source / "pvwatts-v5-reference.json").read_text())
    for case in fixture["dcCases"]:
        case["expectedDcPowerW"] = float(pvsystem.pvwatts_dc(**case["parameters"]))
    for case in fixture["inverterCases"]:
        case["expectedAcPowerW"] = float(inverter.pvwatts(**case["parameters"]))
    for case in fixture["fullChainCases"]:
        chain(case, fixture["profile"])
    print(json.dumps(fixture, allow_nan=False))


if __name__ == "__main__":
    main()
