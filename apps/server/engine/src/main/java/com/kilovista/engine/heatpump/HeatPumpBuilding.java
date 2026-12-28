// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.heatpump;

import com.kilovista.engine.thermal.ThermalKernel;
import com.kilovista.engine.thermal.ThermalNetwork;
import com.kilovista.engine.thermal.ThermalSegment;
import java.util.ArrayList;
import java.util.List;

/** Constant-weather requests coupled to the exact building air node. */
public final class HeatPumpBuilding {
  private HeatPumpBuilding() {}

  public static List<Step> propagate(
      ThermalNetwork network, double initialMassC, double outdoorC, List<Request> requests) {
    HeatPumpModel.performance(outdoorC);
    if (requests.isEmpty()) {
      throw new IllegalArgumentException("At least one heat request is required");
    }
    var result = new ArrayList<Step>();
    double elapsed = 0;
    double mass = initialMassC;
    for (var request : List.copyOf(requests)) {
      var operation = HeatPumpModel.operate(outdoorC, request.requestedW());
      var thermal =
          ThermalKernel.propagate(
              network, mass, outdoorC, operation.deliveredW(), request.durationSeconds());
      result.add(new Step(elapsed, request.durationSeconds(), operation, thermal));
      double next = elapsed + request.durationSeconds();
      HeatPumpModel.nonnegative(next);
      if (next <= elapsed) {
        throw new IllegalArgumentException("Every heat request must advance time");
      }
      elapsed = next;
      mass = thermal.massTrajectory().terminalC();
    }
    return List.copyOf(result);
  }

  public record Request(double durationSeconds, double requestedW) {
    public Request {
      HeatPumpModel.nonnegative(durationSeconds);
      HeatPumpModel.nonnegative(requestedW);
      if (durationSeconds == 0) {
        throw new IllegalArgumentException("A heat-request duration must be positive");
      }
    }
  }

  public record Step(
      double startSeconds,
      double durationSeconds,
      HeatPumpModel.Operation operation,
      ThermalSegment thermal) {}
}
