// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.pv.PvAcPower;
import com.kilovista.engine.pv.PvDcPower;
import com.kilovista.engine.pv.PvDeltaT;
import com.kilovista.engine.pv.PvEquipment;
import com.kilovista.engine.pv.PvIrradiance;
import com.kilovista.engine.pv.PvParameter;
import com.kilovista.engine.pv.PvParameterKind;
import com.kilovista.engine.pv.PvResolvedProfile;
import com.kilovista.engine.pv.PvSite;
import com.kilovista.engine.pv.PvSolarPosition;
import com.kilovista.engine.pv.PvSpaGeometry;
import com.kilovista.engine.pv.PvWeatherSample;
import com.kilovista.engine.world.ClearSky;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.cases.RoofCase.Direction;
import java.util.List;
import java.util.stream.IntStream;

/** Per kWp, with independent strings feeding one inverter. */
record RoofSun(PvSolarPosition sun, PvWeatherSample weather) {

  private static final PvSite SITE = new PvSite(52, 21, 100);

  private static final double MODULE_WIND_MPS = 2;

  private static final PvResolvedProfile PROFILE =
      new PvResolvedProfile(
          new PvParameter(PvParameterKind.GROUND_ALBEDO, .2),
          new PvParameter(PvParameterKind.TEMPERATURE_COEFFICIENT, -.004),
          new PvParameter(PvParameterKind.HEAT_LOSS_COEFFICIENT, 25),
          new PvParameter(PvParameterKind.WIND_LOSS_COEFFICIENT, 6.84),
          new PvParameter(PvParameterKind.NOMINAL_INVERTER_EFFICIENCY, .96),
          new PvParameter(PvParameterKind.STANDBY_POWER, 0),
          new PvParameter(PvParameterKind.OTHER_DC_LOSS, .05),
          new PvParameter(PvParameterKind.SOILING_LOSS, .01),
          new PvParameter(PvParameterKind.SHADING_LOSS, 0),
          new PvParameter(PvParameterKind.SNOW_LOSS, 0),
          new PvDeltaT.EspenakMeeus2007());

  private static final PvEquipment EAST = face(35, 90);

  private static final PvEquipment SOUTH = face(35, 180);

  private static final PvEquipment WEST = face(35, 270);

  static PvEquipment face(double tilt, double azimuth) {
    return new PvEquipment(1000, 1000, tilt, azimuth, PROFILE);
  }

  static List<RoofSun> day(Season season, double scale) {
    var clearDay = season.draw(2026, 3);
    return IntStream.range(0, WorldTime.STEPS)
        .mapToObj(i -> quarter(season, clearDay, i, scale))
        .toList();
  }

  private static RoofSun quarter(Season season, WorldDay clearDay, int i, double scale) {
    var instant = season.start().plusSeconds((2L * i + 1) * WorldTime.STEP_MINUTES * 30);
    var position = PvSpaGeometry.evaluate(SITE, instant, PROFILE.deltaT());
    double cosine = StrictMath.cos(StrictMath.toRadians(position.zenithDegrees()));
    int day = instant.atZone(WorldTime.ZONE).getDayOfYear();
    double extra = 1353 * (1 + .033 * StrictMath.cos(2 * Math.PI * day / 365));
    double ghi = ClearSky.ghiAt(instant.toEpochMilli());
    // Boland 15-minute coefficients (pvlib.irradiance.boland). Hold the split under stress.
    double kt = Math.min(1, ghi / (extra * Math.max(.065, cosine)));
    double diffuse = ghi / (1 + StrictMath.exp(8.645 * (kt - .613)));
    double dni = position.zenithDegrees() > 87 ? 0 : Math.min(extra, (ghi - diffuse) / cosine);
    var sample =
        new PvWeatherSample(
            instant,
            dni * scale,
            (ghi - dni * cosine) * scale,
            ghi * scale,
            season.outdoorC(i, clearDay),
            MODULE_WIND_MPS);
    return new RoofSun(position, sample);
  }

  PvDcPower dc(PvEquipment face) {
    return PvDcPower.evaluate(face, weather, PvIrradiance.project(sun, face, weather));
  }

  PvDcPower dc(Direction direction) {
    return switch (direction) {
      case EAST -> dc(EAST);
      case SOUTH -> dc(SOUTH);
      case WEST -> dc(WEST);
      case SPLIT -> mean(dc(EAST), dc(WEST));
    };
  }

  private static PvDcPower mean(PvDcPower a, PvDcPower b) {
    return new PvDcPower(
        (a.cellTemperatureCelsius() + b.cellTemperatureCelsius()) / 2,
        (a.idealPowerW() + b.idealPowerW()) / 2,
        (a.powerW() + b.powerW()) / 2);
  }

  double ac(Direction direction) {
    return PvAcPower.evaluate(SOUTH, dc(direction)).acPowerW();
  }
}
