// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** Intern identical watt series across policies, including homes without a car. */
public final class WorldDistrictPreviewOffline {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final Map<List<Long>, Integer> watts = new LinkedHashMap<>();

  private WorldDistrictPreviewOffline() {}

  public static void main(String[] args) throws IOException {
    var output = Files.createDirectories(Path.of(args[0])).resolve("world-district.json");
    Files.writeString(output, new WorldDistrictPreviewOffline().bundle());
  }

  private String bundle() {
    var district = WorldDistrict.generate(WorldEstate.DEFAULT_SEED);
    var root = JSON.createObjectNode();
    var houses = root.putArray("housesB");
    for (var house : district.estateB().houses()) {
      var row = houses.addObject();
      row.put("id", house.id()).put("feeder", house.feeder());
      row.put("x", house.x()).put("y", house.y());
      row.put("hasPv", house.hasPv()).put("hasCar", house.car().isPresent());
      row.put("base", series(house.baseW()));
      row.put("pv", series(house.pvW()));
    }
    var runs = root.putArray("runs");
    for (double share : List.of(0.0, 0.5, 1.0)) {
      for (var timers : WorldScenario.Timers.values()) {
        var scenario = new WorldScenario(district.seed(), WorldDistrict.HOUSES, share, timers, 0);
        runs.add(result(district, WorldDistrictRun.simulate(district, scenario)));
      }
    }
    var rows =
        watts.keySet().stream().map(JSON::writeValueAsString).collect(Collectors.joining(",\n"));
    var header = JSON.writeValueAsString(root).replace("},{\"nightShare", "},\n{\"nightShare");
    return header.substring(0, header.length() - 1) + ",\"watts\":[\n" + rows + "\n]}\n";
  }

  private int series(List<Double> values) {
    var row = values.stream().map(Math::round).toList();
    return watts.computeIfAbsent(row, ignored -> watts.size());
  }

  private ObjectNode result(WorldDistrict district, WorldDistrictRun run) {
    var row = JSON.createObjectNode();
    row.put("nightShare", run.scenario().nightShare());
    row.put("timers", run.scenario().timers().name());
    row.put("carsReady", run.carsReady());
    row.put(
        "cars", run.estateA().cars().size() + run.estateB().cars().size() + run.blockCars().size());
    row.set("A", estate(district.estateA(), run.estateA()));
    row.set("B", estate(district.estateB(), run.estateB()));
    var substation = row.putArray("substationRatio");
    row.put("blockReady", run.blockCars().stream().allMatch(WorldRun.CarResult::ready));
    var steps = row.putArray("steps");
    for (var step : run.steps()) {
      substation.add(ratio(step.substationRatio()));
      var block = step.block();
      var groups =
          steps
              .addObject()
              .putObject("block")
              .put("connectionW", Math.round(block.connectionW()))
              .put("connectionRatio", ratio(block.connectionRatio()))
              .put("heatPumpW", Math.round(block.heatPumpW()))
              .put("pvW", Math.round(block.pvW()))
              .put("chargingW", Math.round(block.chargingW()))
              .putArray("floorGroupsW");
      block.floorGroupsW().forEach(value -> groups.add(Math.round(value)));
    }
    peaks(row, substation);
    return row;
  }

  private ObjectNode estate(WorldEstate estate, WorldRun run) {
    var row = JSON.createObjectNode();
    var costs = row.putArray("houseCost");
    run.houseCost().forEach(cost -> costs.add(money(cost)));
    var steps = run.steps();
    var transformer = row.putArray("transformerRatio");
    var power = row.putArray("transformerW");
    var solar = row.putArray("solarW");
    var demand = row.putArray("demandW");
    for (var step : steps) {
      power.add(Math.round(step.transformerW()));
      solar.add(Math.round(step.houses().stream().mapToDouble(h -> h.power().pvW()).sum()));
      transformer.add(ratio(step.transformerRatio()));
      demand.add(
          Math.round(
              step.houses().stream()
                  .mapToDouble(h -> h.power().baseW() + h.power().chargingW())
                  .sum()));
    }
    peaks(row, transformer);
    var feeders = row.putArray("feederRatios");
    for (int id = 0; id < estate.feederCount(); id++) {
      var feeder = feeders.addArray();
      for (var step : steps) {
        feeder.add(ratio(step.feederRatios().get(id)));
      }
    }
    var net = row.putArray("net");
    for (var house : estate.houses()) {
      net.add(series(steps.stream().map(s -> s.houses().get(house.id()).power().netW()).toList()));
    }
    var cars = row.putArray("cars");
    for (var result : run.cars()) {
      int id = result.houseId();
      var car = estate.houses().get(id).car().orElseThrow();
      var entry = cars.addObject();
      entry.put("houseId", id).put("ready", result.ready());
      entry.put("arrival", car.arrival().toString()).put("departure", car.departure().toString());
      entry
          .put("needWh", Math.round(car.needWh()))
          .put("shortWh", Math.round(result.shortKwh() * 1000));
      entry.put(
          "charging",
          series(steps.stream().map(s -> s.houses().get(id).power().chargingW()).toList()));
    }
    return row;
  }

  // Same noon to 22:00 and 22:00 to noon windows as WorldRun.
  private static void peaks(ObjectNode row, ArrayNode readings) {
    peak(row.putObject("eveningPeak"), readings, 0, 40);
    peak(row.putObject("nightPeak"), readings, 40, readings.size());
  }

  private static void peak(ObjectNode peak, ArrayNode readings, int first, int end) {
    int best = first;
    for (int step = first + 1; step < end; step++) {
      if (readings.get(step).doubleValue() > readings.get(best).doubleValue()) {
        best = step;
      }
    }
    peak.put("step", best).set("ratio", readings.get(best));
  }

  private static double ratio(double value) {
    return Math.round(value * 10_000) / 10_000.0;
  }

  private static double money(double value) {
    return Math.round(value * 100) / 100.0;
  }
}
