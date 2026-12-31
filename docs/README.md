<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Riverside

[Install the game](installation.md), add the [optional rival](installation.md#optional-rival),
[trace a challenge in Grafana](installation.md#trace-a-rival-game) and see
[where years and rival runs are stored](local-data.md).

## Play and inspect a run

- [Gallery](gallery.md)
- [HTTP API with curl examples](api.md) for cases, campaign plans, free play,
  finales and the rival, and the [OpenAPI document](../validation/openapi/1.0.0/openapi.json)
- [Estate and district physics, seasonal draws and campaign rules](simulation.md)
- [Navigation](navigation.md), [languages](languages.md) and
  [shared controls](screens.md)

## Development

- [Project goals for reviewers and agents](development.md#project-goals-for-reviewers-and-agents)
- [Development and checks](development.md)
- [Server boundaries and recovery](server.md)
- [Technology stack, benchmark and balance report](tech-stack.md)
- [Reference data and verification](../validation/README.md)

## Case calculations

- East-west roof uses [solar position and panel power](pv-power.md).
- Before the frost uses [building temperatures and heat pumps](thermal-model.md).
- The dearest quarter hour uses [peak demand charges](demand-charge.md).
