package dev.slinky.config;

import dev.slinky.config.RecoveredJsonRuntime;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.FileAttribute;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.Set;

public final class ConfigurationFiles {
    private ConfigurationFiles() {
    }

    public static int initializePath(WidePath path, Host host) {
        char[] base = host.environment();
        if (base != null && base[0] != '\u0000') {
            int length = ConfigurationFiles.length(base);
            char[] copy = host.allocateWide((long)length + 1L);
            if (copy == null) {
                return 1005;
            }
            System.arraycopy(base, 0, copy, 0, length);
            path.text = copy;
            return 0;
        }
        return 1004;
    }

    public static int appendPath(WidePath path, byte[] component, Host host) {
        int oldLength = ConfigurationFiles.length(path.text);
        int componentLength = RecoveredJsonRuntime.stringLength(component, 0);
        char[] next = host.allocateWide(261L);
        if (next == null) {
            return 1005;
        }
        long capacity = oldLength + componentLength + 2;
        host.formatPath(next, capacity, path.text, component);
        host.release(path.text);
        path.text = next;
        return 0;
    }

    public static void parentPath(WidePath path) {
        int offset = ConfigurationFiles.length(path.text);
        int destination = 0;
        do {
            if (path.text[offset] != '\\') continue;
            destination = offset;
            break;
        } while (--offset != 0);
        path.text[destination] = '\u0000';
    }

    public static int ensureDirectory(WidePath path, Host host) {
        return host.createDirectory(path.text) == 0 && host.lastError() != 183 ? 1014 : 0;
    }

    public static int deletePath(WidePath path, Host host) {
        return host.deleteFile(path.text) != 0 ? 0 : 1011;
    }

    public static int readText(WidePath path, Text output, Host host) {
        int result;
        long length;
        byte[] buffer;
        Object handle;
        block10: {
            handle = host.open(path.text, Integer.MIN_VALUE, 1, 3);
            if (handle == null) {
                return 1008;
            }
            int size = host.size(handle);
            if (size == -1) {
                host.close(handle);
                return 1007;
            }
            buffer = host.allocateBytes(Integer.toUnsignedLong(size + 1));
            if (buffer == null) {
                return 1005;
            }
            length = Integer.toUnsignedLong(size);
            long total = 0L;
            result = 0;
            if (size != 0) {
                Count read = new Count();
                while (host.read(handle, buffer, total, size - (int)total, read)) {
                    if (read.value == 0) {
                        result = 1018;
                    } else if (Long.compareUnsigned(total += Integer.toUnsignedLong(read.value), length) < 0) continue;
                    break block10;
                }
                result = 1009;
            }
        }
        if (result != 0) {
            host.release(buffer);
        } else {
            if (length >= (long)buffer.length) {
                throw new IllegalArgumentException("File service returned unbacked storage");
            }
            buffer[(int)length] = 0;
            output.bytes = buffer;
        }
        host.close(handle);
        return result;
    }

    public static int writeText(WidePath path, byte[] text, int replaceByte, int incomingCount, Host host) {
        Object handle = host.open(path.text, 0x40000000, 0, (replaceByte & 0xFF) + 1);
        if (handle == null) {
            return host.lastError() == 80 ? 1012 : 1008;
        }
        long length = RecoveredJsonRuntime.stringLength(text, 0);
        long total = 0L;
        Count written = new Count();
        written.value = incomingCount;
        int result = 0;
        while (Long.compareUnsigned(total, length) < 0) {
            boolean success = host.write(handle, text, total, (int)length - (int)total, written);
            total += Integer.toUnsignedLong(written.value);
            if (success) continue;
            result = 1010;
            break;
        }
        host.close(handle);
        return result;
    }

    public static void releasePath(WidePath path, Host host) {
        host.release(path.text);
        path.text = null;
    }

    public static int length(char[] text) {
        for (int index = 0; index < text.length; ++index) {
            if (text[index] != '\u0000') continue;
            return index;
        }
        throw new IllegalArgumentException("Wide path lacks terminator");
    }

    public static char[] wide(String text) {
        return Arrays.copyOf(text.toCharArray(), text.length() + 1);
    }

    public static final class WidePath {
        public char[] text;
    }

    public static final class Text {
        public byte[] bytes;
    }

    public static final class NioHost
    implements Host,
    AutoCloseable {
        private final Path environment;
        private final Set<FileChannel> opened = Collections.newSetFromMap(new IdentityHashMap());
        private int error;

        public NioHost(Path environment) {
            this.environment = environment;
        }

        @Override
        public char[] environment() {
            return this.environment == null ? null : ConfigurationFiles.wide(this.environment.toString());
        }

        @Override
        public char[] allocateWide(long count) {
            return count >= 0L && count <= 0x7FFFFFF7L ? new char[(int)count] : null;
        }

        @Override
        public byte[] allocateBytes(long count) {
            return count >= 0L && count <= 0x7FFFFFF7L ? new byte[(int)count] : null;
        }

        @Override
        public void release(Object allocation) {
        }

        @Override
        public int formatPath(char[] destination, long capacity, char[] base, byte[] component) {
            String result = new String(base, 0, ConfigurationFiles.length(base)) + "\\" + RecoveredJsonRuntime.utf8CString(component);
            if (capacity > 0L && capacity <= (long)destination.length && (long)result.length() < capacity) {
                result.getChars(0, result.length(), destination, 0);
                destination[result.length()] = '\u0000';
                return result.length();
            }
            destination[0] = '\u0000';
            return -1;
        }

        private Path path(char[] text) {
            return Paths.get(new String(text, 0, ConfigurationFiles.length(text)), new String[0]);
        }

        @Override
        public int lastError() {
            return this.error;
        }

        private void failure(Exception failed) {
            this.error = failed instanceof FileAlreadyExistsException ? 80 : (failed instanceof NoSuchFileException ? 2 : 5);
        }

        @Override
        public int createDirectory(char[] path) {
            try {
                Files.createDirectory(this.path(path), new FileAttribute[0]);
                return 1;
            }
            catch (FileAlreadyExistsException var3) {
                this.error = 183;
                return 0;
            }
            catch (IOException | InvalidPathException var4) {
                this.failure(var4);
                return 0;
            }
        }

        @Override
        public int deleteFile(char[] path) {
            try {
                Files.delete(this.path(path));
                return 1;
            }
            catch (IOException | InvalidPathException var3) {
                this.failure(var3);
                return 0;
            }
        }

        @Override
        public Object open(char[] path, int access, int sharing, int creation) {
            try {
                HashSet<StandardOpenOption> options = new HashSet<StandardOpenOption>();
                options.add(access == Integer.MIN_VALUE ? StandardOpenOption.READ : StandardOpenOption.WRITE);
                if (creation == 1) {
                    options.add(StandardOpenOption.CREATE_NEW);
                } else if (creation == 2) {
                    options.add(StandardOpenOption.CREATE);
                    options.add(StandardOpenOption.TRUNCATE_EXISTING);
                } else if (creation != 3) {
                    throw new IOException("Unsupported file creation disposition");
                }
                FileChannel channel = FileChannel.open(this.path(path), options, new FileAttribute[0]);
                this.opened.add(channel);
                return channel;
            }
            catch (IOException | InvalidPathException var7) {
                this.failure(var7);
                return null;
            }
        }

        @Override
        public int size(Object handle) {
            try {
                return (int)((FileChannel)handle).size();
            }
            catch (IOException var3) {
                this.failure(var3);
                return -1;
            }
        }

        private ByteBuffer buffer(byte[] bytes, long offset, int requested) {
            long count = Integer.toUnsignedLong(requested);
            if (offset >= 0L && offset <= (long)bytes.length && count <= (long)bytes.length - offset) {
                return ByteBuffer.wrap(bytes, (int)offset, (int)count);
            }
            throw new IllegalArgumentException("Unbacked file transfer range");
        }

        @Override
        public boolean read(Object handle, byte[] destination, long offset, int requested, Count count) {
            try {
                int read = ((FileChannel)handle).read(this.buffer(destination, offset, requested));
                count.value = Math.max(read, 0);
                return true;
            }
            catch (IOException var8) {
                this.failure(var8);
                return false;
            }
        }

        @Override
        public boolean write(Object handle, byte[] source, long offset, int requested, Count count) {
            try {
                count.value = ((FileChannel)handle).write(this.buffer(source, offset, requested));
                return true;
            }
            catch (IOException var8) {
                this.failure(var8);
                return false;
            }
        }

        /*
         * WARNING - Removed try catching itself - possible behaviour change.
         */
        @Override
        public void close(Object handle) {
            FileChannel channel = (FileChannel)handle;
            try {
                channel.close();
            }
            catch (IOException var7) {
                this.failure(var7);
            }
            finally {
                this.opened.remove(channel);
            }
        }

        @Override
        public void close() {
            for (FileChannel channel : new ArrayList<FileChannel>(this.opened)) {
                this.close(channel);
            }
        }
    }

    public static interface Host {
        public char[] environment();

        public char[] allocateWide(long var1);

        public byte[] allocateBytes(long var1);

        public void release(Object var1);

        public int formatPath(char[] var1, long var2, char[] var4, byte[] var5);

        public int createDirectory(char[] var1);

        public int deleteFile(char[] var1);

        public int lastError();

        public Object open(char[] var1, int var2, int var3, int var4);

        public int size(Object var1);

        public boolean read(Object var1, byte[] var2, long var3, int var5, Count var6);

        public boolean write(Object var1, byte[] var2, long var3, int var5, Count var6);

        public void close(Object var1);
    }

    public static final class Failure
    extends IOException {
        public final int code;

        public Failure(int code) {
            super("Configuration file service returned " + code);
            this.code = code;
        }
    }

    public static final class Count {
        public int value;
    }
}

