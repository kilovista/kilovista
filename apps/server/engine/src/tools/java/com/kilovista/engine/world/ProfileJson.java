// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.io.IOException;
import java.io.Serial;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFileAttributeView;
import tools.jackson.core.JsonGenerator;
import tools.jackson.core.util.MinimalPrettyPrinter;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Keep one profile per line for small diffs and atomic updates of both web bundles. */
public final class ProfileJson extends MinimalPrettyPrinter {
  @Serial private static final long serialVersionUID = 1L;

  public static final JsonMapper JSON = JsonMapper.builder().build();

  private static final int PROFILE_DEPTH = 2;

  private ProfileJson() {}

  public static String format(ObjectNode root) {
    return JSON.writer().with(new ProfileJson()).writeValueAsString(root) + "\n";
  }

  public static void write(String[] args, String file, String bundle) throws IOException {
    if (args.length != 1 || !Path.of(args[0]).isAbsolute()) {
      throw new IllegalArgumentException("Expected an absolute directory for the world bundle");
    }
    var directory = Files.createDirectories(Path.of(args[0]));
    var output = directory.resolve(file);
    var pending = Files.createTempFile(directory, file, ".tmp");
    try {
      Files.writeString(pending, bundle);
      if (Files.isRegularFile(output, LinkOption.NOFOLLOW_LINKS)
          && Files.getFileStore(directory)
              .supportsFileAttributeView(PosixFileAttributeView.class)) {
        Files.setPosixFilePermissions(
            pending, Files.getPosixFilePermissions(output, LinkOption.NOFOLLOW_LINKS));
      }
      Files.move(
          pending, output, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    } finally {
      Files.deleteIfExists(pending);
    }
  }

  @Override
  public void writeObjectEntrySeparator(JsonGenerator out) {
    super.writeObjectEntrySeparator(out);
    if ("houseBaseW".equals(out.streamWriteContext().currentName())
        || "housePvW".equals(out.streamWriteContext().currentName())) {
      out.writeRaw('\n');
    }
  }

  @Override
  public void beforeArrayValues(JsonGenerator out) {
    lineBreak(out, false);
  }

  @Override
  public void writeArrayValueSeparator(JsonGenerator out) {
    super.writeArrayValueSeparator(out);
    lineBreak(out, true);
  }

  @Override
  public void writeEndArray(JsonGenerator out, int size) {
    lineBreak(out, false);
    super.writeEndArray(out, size);
  }

  private static void lineBreak(JsonGenerator out, boolean between) {
    var context = out.streamWriteContext();
    if (context.getNestingDepth() == PROFILE_DEPTH) {
      String key = context.getParent().currentName();
      if (!"housesB".equals(key) && (between || !"runs".equals(key))) {
        out.writeRaw('\n');
      }
    }
  }
}
