// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

public final class ThermalKernel {
  private ThermalKernel() {}

  public static ThermalSegment propagate(
      ThermalNetwork network,
      double initialMassC,
      double outdoorC,
      double heatW,
      double durationSeconds) {
    ThermalNetwork.finite(initialMassC);
    ThermalNetwork.finite(outdoorC);
    ThermalNetwork.finite(heatW);
    double resistance = network.outdoorResistanceKPerW() + network.massResistanceKPerW();
    double equilibrium = ThermalNetwork.finite(outdoorC + heatW * network.outdoorResistanceKPerW());
    double tau = network.capacitanceJPerK() * resistance;
    var mass = new ThermalTrajectory(initialMassC, equilibrium, tau, durationSeconds);
    double airInitial =
        initialMassC + (equilibrium - initialMassC) * (network.massResistanceKPerW() / resistance);
    var air = new ThermalTrajectory(airInitial, equilibrium, tau, durationSeconds);
    double delivered = ThermalNetwork.finite(heatW * durationSeconds);
    double loss =
        ThermalNetwork.finite(
            air.integralDifferenceBetween(outdoorC, 0, durationSeconds)
                / network.outdoorResistanceKPerW());
    double stored =
        ThermalNetwork.finite(network.capacitanceJPerK() * mass.changeAt(durationSeconds));
    return new ThermalSegment(
        mass, air, new ThermalEnergy(delivered, loss, stored, delivered - loss - stored));
  }
}
