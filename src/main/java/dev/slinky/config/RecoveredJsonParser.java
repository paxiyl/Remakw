package dev.slinky.config;

import dev.slinky.config.RecoveredJsonRuntime;

public final class RecoveredJsonParser {
    private static final byte[] NULL_BYTES = RecoveredJsonRuntime.cString("null");
    private static final byte[] FALSE_BYTES = RecoveredJsonRuntime.cString("false");
    private static final byte[] TRUE_BYTES = RecoveredJsonRuntime.cString("true");

    private RecoveredJsonParser() {
    }

    private static boolean accessible(ParseBuffer buffer) {
        return Long.compareUnsigned(buffer.offset, buffer.length) < 0;
    }

    public static void skipWhitespace_4da00(ParseBuffer buffer) {
        if (buffer != null && buffer.content != null && RecoveredJsonParser.accessible(buffer)) {
            while (RecoveredJsonParser.accessible(buffer) && (buffer.content[(int)buffer.offset] & 0xFF) <= 32) {
                ++buffer.offset;
            }
            if (buffer.offset == buffer.length) {
                --buffer.offset;
            }
        }
    }

    public static RecoveredJsonRuntime.Node parse_4da70(byte[] text, RecoveredJsonRuntime.Context context) {
        return text == null ? null : RecoveredJsonParser.parseLength_4d410((byte[])text, (long)((long)RecoveredJsonRuntime.stringLength((byte[])text, (int)0) + 1L), (int)0, (RecoveredJsonRuntime.Context)context).node;
    }

    public static ParseResult parseLength_4d410(byte[] text, long length, int requireTerminator, RecoveredJsonRuntime.Context context) {
        context.errorContent = null;
        context.errorOffset = 0L;
        ParseBuffer buffer = new ParseBuffer(null, 0L, context);
        RecoveredJsonRuntime.Node item = null;
        if (text != null && length != 0L) {
            buffer = new ParseBuffer(text, length, context);
            item = RecoveredJsonRuntime.newItem(context.allocator);
            if (item != null) {
                if (length >= 5L && (text[0] & 0xFF) == 239 && (text[1] & 0xFF) == 187 && (text[2] & 0xFF) == 191) {
                    buffer.offset = 3L;
                }
                RecoveredJsonParser.skipWhitespace_4da00(buffer);
                if (RecoveredJsonParser.parseValue_4d600(item, buffer, context) != 0) {
                    if (requireTerminator != 0) {
                        RecoveredJsonParser.skipWhitespace_4da00(buffer);
                    }
                    if (requireTerminator == 0 || RecoveredJsonParser.accessible(buffer) && buffer.content[(int)buffer.offset] == 0) {
                        return new ParseResult(item, buffer.offset);
                    }
                }
                RecoveredJsonRuntime.deleteTree_4d240(item, context);
            }
        }
        if (text != null) {
            long position = RecoveredJsonParser.accessible(buffer) ? buffer.offset : (buffer.length != 0L ? buffer.length - 1L : 0L);
            context.errorContent = text;
            context.errorOffset = position;
            return new ParseResult(null, position);
        }
        return new ParseResult(null, 0L);
    }

    public static RecoveredJsonRuntime.Node parseLength_4d410(byte[] text, long length, ParseEnd end, int requireTerminator, RecoveredJsonRuntime.Context context) {
        ParseResult result = RecoveredJsonParser.parseLength_4d410(text, length, requireTerminator, context);
        if (end != null && text != null) {
            end.content = text;
            end.offset = result.endOffset;
        }
        return result.node;
    }

    public static int parseHex_51310(byte[] content, int offset) {
        int value = 0;
        for (int i = 0; i < 4; ++i) {
            int digit;
            int ch = content[offset + i] & 0xFF;
            if ((ch - 48 & 0xFF) < 10) {
                digit = ch - 48;
            } else if ((ch - 65 & 0xFF) < 6) {
                digit = ch - 65 + 10;
            } else {
                if ((ch - 97 & 0xFF) >= 6) {
                    return 0;
                }
                digit = ch - 97 + 10;
            }
            value = (value << 4) + digit;
        }
        return value;
    }

    private static int stringFailure(ParseBuffer buffer, long input, byte[] output) {
        if (output != null) {
            buffer.release.release(output);
        }
        buffer.offset = input;
        return 0;
    }

    public static int parseString_50b60(RecoveredJsonRuntime.Node item, ParseBuffer buffer, RecoveredJsonRuntime.Context context) {
        long quote = buffer.offset;
        long input = quote + 1L;
        if (quote >= 0L && quote < (long)buffer.content.length && buffer.content[(int)quote] == 34 && input < buffer.length) {
            long end;
            long skipped = 0L;
            for (end = input; end < buffer.length && buffer.content[(int)end] != 34; ++end) {
                if (buffer.content[(int)end] != 92) continue;
                if (end + 1L >= buffer.length) {
                    return RecoveredJsonParser.stringFailure(buffer, input, null);
                }
                ++end;
                ++skipped;
            }
            if (end >= buffer.length) {
                return RecoveredJsonParser.stringFailure(buffer, input, null);
            }
            byte[] output = buffer.allocate.allocateBytes(end - quote - skipped + 1L);
            if (output == null) {
                return RecoveredJsonParser.stringFailure(buffer, input, null);
            }
            int cursor = 0;
            while (input < end) {
                if (buffer.content[(int)input] == 92) {
                    int consumed = 2;
                    switch (buffer.content[(int)input + 1] & 0xFF) {
                        case 34: 
                        case 47: 
                        case 92: {
                            output[cursor++] = buffer.content[(int)input + 1];
                            break;
                        }
                        case 98: {
                            output[cursor++] = 8;
                            break;
                        }
                        case 102: {
                            output[cursor++] = 12;
                            break;
                        }
                        case 110: {
                            output[cursor++] = 10;
                            break;
                        }
                        case 114: {
                            output[cursor++] = 13;
                            break;
                        }
                        case 116: {
                            output[cursor++] = 9;
                            break;
                        }
                        case 117: {
                            int width;
                            if (end - input < 6L) {
                                return RecoveredJsonParser.stringFailure(buffer, input, output);
                            }
                            int code = RecoveredJsonParser.parseHex_51310(buffer.content, (int)input + 2);
                            consumed = 6;
                            if ((code & 0xFC00) == 56320) {
                                return RecoveredJsonParser.stringFailure(buffer, input, output);
                            }
                            if ((code & 0xFC00) == 55296) {
                                if (end - input < 12L || buffer.content[(int)input + 6] != 92 || buffer.content[(int)input + 7] != 117) {
                                    return RecoveredJsonParser.stringFailure(buffer, input, output);
                                }
                                int second = RecoveredJsonParser.parseHex_51310(buffer.content, (int)input + 8);
                                if (Integer.compareUnsigned(second - 57344, -1024) < 0) {
                                    return RecoveredJsonParser.stringFailure(buffer, input, output);
                                }
                                code = ((code & 0x3FF) << 10) + (second & 0x3FF) + 65536;
                                consumed = 12;
                            }
                            if (code < 128) {
                                output[cursor++] = (byte)code;
                                break;
                            }
                            width = code < 128 ? 1 : (code < 2048 ? 2 : (code < 65536 ? 3 : 4));
                            if (code > 0x10FFFF) {
                                return RecoveredJsonParser.stringFailure(buffer, input, output);
                            }
                            int rest = code;
                            for (int index = width - 1; index != 0; --index) {
                                output[cursor + index] = (byte)(rest & 0x3F | 0x80);
                                rest >>>= 6;
                            }
                            output[cursor] = (byte)(rest | (width == 2 ? 192 : (width == 3 ? 224 : 240)));
                            cursor += width;
                            break;
                        }
                        default: {
                            return RecoveredJsonParser.stringFailure(buffer, input, output);
                        }
                    }
                    input += (long)consumed;
                    continue;
                }
                output[cursor++] = buffer.content[(int)input++];
            }
            output[cursor] = 0;
            item.type = 16;
            item.valueString = output;
            buffer.offset = end + 1L;
            return 1;
        }
        return RecoveredJsonParser.stringFailure(buffer, input, null);
    }

    public static int parseObject_51000(RecoveredJsonRuntime.Node item, ParseBuffer buffer, RecoveredJsonRuntime.Context context) {
        if (Long.compareUnsigned(buffer.depth, 999L) > 0) {
            return 0;
        }
        ++buffer.depth;
        if (RecoveredJsonParser.accessible(buffer) && buffer.content[(int)buffer.offset] == 123) {
            RecoveredJsonRuntime.Node head;
            block10: {
                RecoveredJsonRuntime.Node next;
                int current;
                ++buffer.offset;
                RecoveredJsonParser.skipWhitespace_4da00(buffer);
                if (!RecoveredJsonParser.accessible(buffer)) {
                    --buffer.offset;
                    return 0;
                }
                if (buffer.content[(int)buffer.offset] == 125) {
                    --buffer.depth;
                    item.type = 64;
                    item.child = null;
                    ++buffer.offset;
                    return 1;
                }
                --buffer.offset;
                head = null;
                RecoveredJsonRuntime.Node tail = null;
                do {
                    if ((next = RecoveredJsonRuntime.newItem(buffer.allocate)) == null) {
                        if (head != null) {
                            RecoveredJsonRuntime.deleteTree_4d240(head, context);
                        }
                        return 0;
                    }
                    if (tail != null) {
                        tail.next = next;
                        next.previous = tail;
                    } else {
                        head = next;
                    }
                    tail = next;
                    ++buffer.offset;
                    RecoveredJsonParser.skipWhitespace_4da00(buffer);
                    if (RecoveredJsonParser.parseString_50b60(next, buffer, context) == 0) break block10;
                    RecoveredJsonParser.skipWhitespace_4da00(buffer);
                    next.name = next.valueString;
                    next.valueString = null;
                    if (!RecoveredJsonParser.accessible(buffer) || buffer.content[(int)buffer.offset] != 58) break block10;
                    ++buffer.offset;
                    RecoveredJsonParser.skipWhitespace_4da00(buffer);
                    if (RecoveredJsonParser.parseValue_4d600(next, buffer, context) == 0) break block10;
                    RecoveredJsonParser.skipWhitespace_4da00(buffer);
                    if (!RecoveredJsonParser.accessible(buffer)) break block10;
                } while ((current = buffer.content[(int)buffer.offset] & 0xFF) == 44);
                if (current == 125) {
                    --buffer.depth;
                    head.previous = next;
                    item.type = 64;
                    item.child = head;
                    ++buffer.offset;
                    return 1;
                }
            }
            RecoveredJsonRuntime.deleteTree_4d240(head, context);
            return 0;
        }
        return 0;
    }

    private static int parseArray(RecoveredJsonRuntime.Node item, ParseBuffer buffer, RecoveredJsonRuntime.Context context) {
        RecoveredJsonRuntime.Node head;
        block10: {
            RecoveredJsonRuntime.Node next;
            int current;
            if (Long.compareUnsigned(buffer.depth, 999L) > 0) {
                return 0;
            }
            ++buffer.depth;
            if (buffer.content[(int)buffer.offset] != 91) {
                return 0;
            }
            ++buffer.offset;
            RecoveredJsonParser.skipWhitespace_4da00(buffer);
            if (!RecoveredJsonParser.accessible(buffer)) {
                --buffer.offset;
                return 0;
            }
            if (buffer.content[(int)buffer.offset] == 93) {
                --buffer.depth;
                item.type = 32;
                item.child = null;
                ++buffer.offset;
                return 1;
            }
            --buffer.offset;
            head = null;
            RecoveredJsonRuntime.Node tail = null;
            do {
                if ((next = RecoveredJsonRuntime.newItem(buffer.allocate)) == null) {
                    if (head != null) {
                        RecoveredJsonRuntime.deleteTree_4d240(head, context);
                    }
                    return 0;
                }
                if (tail != null) {
                    tail.next = next;
                    next.previous = tail;
                } else {
                    head = next;
                }
                tail = next;
                ++buffer.offset;
                RecoveredJsonParser.skipWhitespace_4da00(buffer);
                if (RecoveredJsonParser.parseValue_4d600(next, buffer, context) == 0) break block10;
                RecoveredJsonParser.skipWhitespace_4da00(buffer);
                if (!RecoveredJsonParser.accessible(buffer)) break block10;
            } while ((current = buffer.content[(int)buffer.offset] & 0xFF) == 44);
            if (current == 93) {
                --buffer.depth;
                head.previous = next;
                item.type = 32;
                item.child = head;
                ++buffer.offset;
                return 1;
            }
        }
        RecoveredJsonRuntime.deleteTree_4d240(head, context);
        return 0;
    }

    private static boolean literal(byte[] content, long length, long offset, byte[] expected, int width, RecoveredJsonRuntime.Context context) {
        return Long.compareUnsigned(offset + (long)width, length) <= 0 && context.comparisons.compareBytes(content, (int)offset, expected, width) == 0;
    }

    public static int parseValue_4d600(RecoveredJsonRuntime.Node item, ParseBuffer buffer, RecoveredJsonRuntime.Context context) {
        if (buffer != null && buffer.content != null) {
            byte[] content = buffer.content;
            long length = buffer.length;
            long offset = buffer.offset;
            if (RecoveredJsonParser.literal(content, length, offset, NULL_BYTES, 4, context)) {
                item.type = 4;
                buffer.offset = offset + 4L;
                return 1;
            }
            if (RecoveredJsonParser.literal(content, length, offset, FALSE_BYTES, 5, context)) {
                item.type = 1;
                buffer.offset = offset + 5L;
                return 1;
            }
            if (RecoveredJsonParser.literal(content, length, offset, TRUE_BYTES, 4, context)) {
                item.type = 2;
                item.valueInteger = 1;
                buffer.offset = offset + 4L;
                return 1;
            }
            if (Long.compareUnsigned(offset, length) >= 0) {
                return 0;
            }
            int ch = content[(int)offset] & 0xFF;
            if (ch == 34) {
                return RecoveredJsonParser.parseString_50b60(item, buffer, context);
            }
            if (ch == 123) {
                return RecoveredJsonParser.parseObject_51000(item, buffer, context);
            }
            if (ch == 91) {
                return RecoveredJsonParser.parseArray(item, buffer, context);
            }
            if (ch != 45 && (ch - 48 & 0xFF) >= 10) {
                return 0;
            }
            int decimal = context.numbers.decimalPoint();
            if (buffer.content == null) {
                return 0;
            }
            byte[] number = new byte[64];
            for (int count = 0; count < 63 && buffer.offset + (long)count < buffer.length; ++count) {
                int current = buffer.content[(int)buffer.offset + count] & 0xFF;
                if (current >= 48 && current <= 57) {
                    number[count] = (byte)current;
                    continue;
                }
                if (current != 43 && current != 45 && current != 101 && current != 69) {
                    if (current != 46) break;
                    number[count] = (byte)decimal;
                    continue;
                }
                number[count] = (byte)current;
            }
            RecoveredJsonRuntime.ParsedNumber parsed = context.numbers.parse(number);
            if (parsed.consumed == 0) {
                return 0;
            }
            item.valueNumber = parsed.value;
            item.valueInteger = RecoveredJsonRuntime.saturatedInteger(parsed.value);
            item.type = 8;
            buffer.offset += (long)parsed.consumed;
            return 1;
        }
        return 0;
    }

    public static final class ParseResult {
        public final RecoveredJsonRuntime.Node node;
        public final long endOffset;

        private ParseResult(RecoveredJsonRuntime.Node node, long endOffset) {
            this.node = node;
            this.endOffset = endOffset;
        }

        public boolean succeeded() {
            return this.node != null;
        }
    }

    public static final class ParseEnd {
        public byte[] content;
        public long offset;
    }

    public static final class ParseBuffer {
        public byte[] content;
        public long length;
        public long offset;
        public long depth;
        public RecoveredJsonRuntime.Allocator allocate;
        public RecoveredJsonRuntime.Allocator release;
        public RecoveredJsonRuntime.Resizer resize;

        public ParseBuffer(byte[] content, long length, RecoveredJsonRuntime.Context context) {
            if (length < 0L || content != null && length > (long)content.length) {
                throw new IllegalArgumentException("JSON byte length exceeds supplied storage");
            }
            this.content = content;
            this.length = length;
            this.allocate = this.release = context.allocator;
            this.resize = context.resizer;
        }
    }
}

