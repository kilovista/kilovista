# SPDX-FileCopyrightText: 2026 Kilovista contributors
# SPDX-License-Identifier: Apache-2.0

"""Reproduce the geometric angles and numerical SPA tables with pvlib."""

from datetime import datetime
import json
from pathlib import Path

import numpy as np
from pvlib import spa


def main():
    source = Path(__file__).resolve().parents[2] / "validation/cases/pv/1.0.0"
    geometry = json.loads((source / "spa-geometric.json").read_text())
    for case in geometry["cases"]:
        seconds = datetime.fromisoformat(case["instant"]).timestamp()
        result = spa.solar_position(
            np.array([seconds]), case["latitudeDegrees"], case["longitudeDegrees"],
            case["altitudeM"], 0.0, 11.0, case["deltaTSeconds"], 0.0, numthreads=1,
        )
        case["zenithDegrees"] = float(result[1, 0])
        case["azimuthDegrees"] = float(result[4, 0])
    terms = {f"{prefix}{i}": getattr(spa, f"{prefix}{i}").tolist()
             for prefix, count in (("L", 6), ("B", 2), ("R", 5)) for i in range(count)}
    nutation = np.column_stack((spa.NUTATION_YTERM_ARRAY, spa.NUTATION_ABCD_ARRAY))
    print(json.dumps({"geometry": geometry, "coefficients": {
        "terms": terms, "nutation": nutation.tolist()}}, allow_nan=False))


if __name__ == "__main__":
    main()
