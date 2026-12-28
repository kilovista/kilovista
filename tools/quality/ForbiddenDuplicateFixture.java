// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

class ForbiddenDuplicateFixture {
  int first(int value) {
    value = value * 2 + 1;
    value = value * 3 + 2;
    value = value * 4 + 3;
    value = value * 5 + 4;
    value = value * 6 + 5;
    value = value * 7 + 6;
    value = value * 8 + 7;
    value = value * 9 + 8;
    value = value * 10 + 9;
    value = value * 11 + 10;
    value = value * 12 + 11;
    value = value * 13 + 12;
    value = value * 14 + 13;
    value = value * 15 + 14;
    value = value * 16 + 15;
    return value;
  }
  int second(int value) {
    value = value * 2 + 1;
    value = value * 3 + 2;
    value = value * 4 + 3;
    value = value * 5 + 4;
    value = value * 6 + 5;
    value = value * 7 + 6;
    value = value * 8 + 7;
    value = value * 9 + 8;
    value = value * 10 + 9;
    value = value * 11 + 10;
    value = value * 12 + 11;
    value = value * 13 + 12;
    value = value * 14 + 13;
    value = value * 15 + 14;
    value = value * 16 + 15;
    return value;
  }
}
