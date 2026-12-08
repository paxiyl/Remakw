package dev.slinky.inject.transform;

import dev.slinky.inject.Mappings;
import org.objectweb.asm.Opcodes;
import org.objectweb.asm.tree.AbstractInsnNode;
import org.objectweb.asm.tree.ClassNode;
import org.objectweb.asm.tree.FieldInsnNode;
import org.objectweb.asm.tree.InsnList;
import org.objectweb.asm.tree.InsnNode;
import org.objectweb.asm.tree.JumpInsnNode;
import org.objectweb.asm.tree.LabelNode;
import org.objectweb.asm.tree.LdcInsnNode;
import org.objectweb.asm.tree.MethodInsnNode;
import org.objectweb.asm.tree.MethodNode;
import org.objectweb.asm.tree.TryCatchBlockNode;
import org.objectweb.asm.tree.VarInsnNode;
import java.util.ArrayList;
import java.util.List;

public final class SlinkyPatches
implements Opcodes {
    static final String GAME_HOOKS = "dev/slinky/client/hook/GameHooks";
    static final String RENDER_HOOKS = "dev/slinky/client/hook/RenderHooks";
    static final String EVENTS = "dev/slinky/client/ClientEventBridge";
    static final String SCRIPT_HOOKS = "dev/slinky/script/ScriptHooks";
    static final String EVENT = "dev/slinky/client/SemanticEvent";
    static final String MINECRAFT = "net/minecraft/client/Minecraft";
    static final String ENTITY = "net/minecraft/entity/Entity";
    static final String LIVING = "net/minecraft/entity/EntityLivingBase";
    static final String PLAYER = "net/minecraft/client/entity/EntityPlayerSP";
    static final String CONTROLLER = "net/minecraft/client/multiplayer/PlayerControllerMP";
    static final String NETWORK = "net/minecraft/network/NetworkManager";
    static final String WORLD = "net/minecraft/world/World";
    static final String RENDER_INFO = "net/minecraft/client/renderer/ActiveRenderInfo";
    static final String RENDER_MANAGER = "net/minecraft/client/renderer/entity/RenderManager";
    static final String LIVING_RENDERER = "net/minecraft/client/renderer/entity/RendererLivingEntity";
    static final String RENDER = "net/minecraft/client/renderer/entity/Render";
    static final String ENTITY_RENDERER = "net/minecraft/client/renderer/EntityRenderer";
    static final String CHUNK_PROVIDER = "net/minecraft/client/multiplayer/ChunkProviderClient";
    static final String GL_STATE = "net/minecraft/client/renderer/GlStateManager";
    static final String GUI_SCREEN = "net/minecraft/client/gui/GuiScreen";

    private SlinkyPatches() {
    }

    static String cls(String named) {
        return Mappings.mapClass(named);
    }

    static String desc(String named) {
        return Mappings.mapDescriptor(named);
    }

    static boolean isCall(AbstractInsnNode insn, String owner, String name, String desc) {
        if (!(insn instanceof MethodInsnNode)) {
            return false;
        }
        MethodInsnNode call = (MethodInsnNode)insn;
        return call.owner.equals(SlinkyPatches.cls(owner)) && call.desc.equals(SlinkyPatches.desc(desc)) && call.name.equals(Mappings.mapMethod(owner, name, desc));
    }

    static boolean isExternalCall(AbstractInsnNode insn, String owner, String name, String desc) {
        if (!(insn instanceof MethodInsnNode)) {
            return false;
        }
        MethodInsnNode call = (MethodInsnNode)insn;
        return call.owner.equals(owner) && call.name.equals(name) && call.desc.equals(desc);
    }

    static MethodInsnNode hook(String owner, String name, String namedDesc) {
        return new MethodInsnNode(184, owner, name, SlinkyPatches.desc(namedDesc), false);
    }

    static AbstractInsnNode nextReal(AbstractInsnNode insn) {
        for (AbstractInsnNode node = insn.getNext(); node != null; node = node.getNext()) {
            if (node.getOpcode() < 0) continue;
            return node;
        }
        return null;
    }

    static int redirectInputLoop(MethodNode method, String extOwner, String extName, String extDesc, String hookOwner, String hookName) {
        int count = 0;
        for (AbstractInsnNode insn : method.instructions.toArray()) {
            AbstractInsnNode body;
            AbstractInsnNode cond;
            if (!SlinkyPatches.isExternalCall(insn, extOwner, extName, extDesc) || (cond = SlinkyPatches.nextReal(insn)) == null || cond.getOpcode() != 153) continue;
            int pollAt = method.instructions.indexOf(insn);
            if (method.instructions.indexOf(((JumpInsnNode)cond).label) <= pollAt || (body = SlinkyPatches.nextReal(cond)) != null && body.getOpcode() == 167 && method.instructions.indexOf(((JumpInsnNode)body).label) <= pollAt) continue;
            method.instructions.set(insn, SlinkyPatches.hook(hookOwner, hookName, extDesc));
            ++count;
        }
        return count;
    }

    /**
     * Finds the start of the click section of {@code Minecraft.runTick}: the test
     * {@code if (thePlayer.isUsingItem()) {...} else { while (gameSettings.keyBindAttack.isPressed()) clickMouse(); ... }}
     * and inserts {@code GameHooks.clickPhase()} in front of it. The anchor is structural - {@code this.thePlayer.xxx()Z}
     * followed by {@code ifeq} to a block that begins with {@code this.gameSettings.keyBindAttack.isPressed()} - so it does
     * not depend on the name of the inherited {@code isUsingItem} call and cannot match the later {@code ifne} use-item test.
     */
    static int clickPhase(MethodNode method) {
        String minecraft = SlinkyPatches.cls(MINECRAFT);
        String player = Mappings.mapField(MINECRAFT, "thePlayer");
        String settings = Mappings.mapField(MINECRAFT, "gameSettings");
        String attackKey = Mappings.mapField("net/minecraft/client/settings/GameSettings", "keyBindAttack");
        int count = 0;
        for (AbstractInsnNode insn : method.instructions.toArray()) {
            AbstractInsnNode use;
            AbstractInsnNode branch;
            AbstractInsnNode field;
            if (!SlinkyPatches.isThis(insn) || (field = SlinkyPatches.nextReal(insn)) == null || field.getOpcode() != 180 || !((FieldInsnNode)field).owner.equals(minecraft) || !((FieldInsnNode)field).name.equals(player)) continue;
            use = SlinkyPatches.nextReal(field);
            if (use == null || use.getOpcode() != 182 || !((MethodInsnNode)use).desc.equals("()Z") || (branch = SlinkyPatches.nextReal(use)) == null || branch.getOpcode() != 153) continue;
            AbstractInsnNode target = SlinkyPatches.nextReal(((JumpInsnNode)branch).label);
            AbstractInsnNode settingsField = target == null ? null : SlinkyPatches.nextReal(target);
            AbstractInsnNode keyField = settingsField == null ? null : SlinkyPatches.nextReal(settingsField);
            AbstractInsnNode pressed = keyField == null ? null : SlinkyPatches.nextReal(keyField);
            if (target == null || !SlinkyPatches.isThis(target) || settingsField.getOpcode() != 180 || !((FieldInsnNode)settingsField).owner.equals(minecraft) || !((FieldInsnNode)settingsField).name.equals(settings) || keyField.getOpcode() != 180 || !((FieldInsnNode)keyField).name.equals(attackKey) || !SlinkyPatches.isCall(pressed, "net/minecraft/client/settings/KeyBinding", "isPressed", "()Z")) continue;
            method.instructions.insertBefore(insn, SlinkyPatches.hook(GAME_HOOKS, "clickPhase", "()V"));
            ++count;
        }
        return count;
    }

    static boolean isThis(AbstractInsnNode insn) {
        return insn instanceof VarInsnNode && insn.getOpcode() == 25 && ((VarInsnNode)insn).var == 0;
    }

    static boolean isReturn(AbstractInsnNode insn) {
        return insn.getOpcode() >= 172 && insn.getOpcode() <= 177;
    }

    static InsnList list(AbstractInsnNode ... nodes) {
        InsnList list = new InsnList();
        for (AbstractInsnNode node : nodes) {
            list.add(node);
        }
        return list;
    }

    static InsnList returnIfTrue() {
        LabelNode proceed = new LabelNode();
        return SlinkyPatches.list(new JumpInsnNode(153, proceed), new InsnNode(177), proceed);
    }

    static int beforeReturns(MethodNode method, InsnFactory factory) {
        int count = 0;
        for (AbstractInsnNode insn : method.instructions.toArray()) {
            if (!SlinkyPatches.isReturn(insn)) continue;
            method.instructions.insertBefore(insn, factory.create());
            ++count;
        }
        return count;
    }

    static int scope(MethodNode method, InsnList entry, InsnFactory exit) {
        LabelNode start = new LabelNode();
        LabelNode end = new LabelNode();
        LabelNode handler = new LabelNode();
        int returns = SlinkyPatches.beforeReturns(method, exit);
        InsnList head = new InsnList();
        if (entry != null) {
            head.add(entry);
        }
        head.add(start);
        method.instructions.insert(head);
        method.instructions.add(end);
        method.instructions.add(handler);
        method.instructions.add(exit.create());
        method.instructions.add(new InsnNode(191));
        method.tryCatchBlocks.add(new TryCatchBlockNode(start, end, handler, null));
        return returns;
    }

    public static List<ClassEdits> create(boolean forge) {
        ArrayList<ClassEdits> patches = new ArrayList<ClassEdits>();
        String doRender = "(Lnet/minecraft/entity/EntityLivingBase;DDDFF)V";
        patches.add(new ClassEdits(LIVING_RENDERER).edit("doRender", doRender, "Chams scope (RenderHooks#beginLiving/endLiving)", -1, method -> SlinkyPatches.scope(method, SlinkyPatches.list(new VarInsnNode(25, 1), SlinkyPatches.hook(RENDER_HOOKS, "beginLiving", "(Lnet/minecraft/entity/EntityLivingBase;)V")), () -> SlinkyPatches.list(SlinkyPatches.hook(RENDER_HOOKS, "endLiving", "()V")))).edit("renderName", "(Lnet/minecraft/entity/EntityLivingBase;DDD)V", "Name Tags hides the vanilla name (cancellable head)", 1, method -> {
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 1), SlinkyPatches.hook(RENDER_HOOKS, "suppressVanillaName", "(Lnet/minecraft/entity/Entity;)Z"));
            entry.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(entry);
            return 1;
        }));
        patches.add(new ClassEdits(RENDER).edit("renderLivingLabel", "(Lnet/minecraft/entity/Entity;Ljava/lang/String;DDDI)V", "Name Tags hides the vanilla label (cancellable head)", 1, method -> {
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 1), SlinkyPatches.hook(RENDER_HOOKS, "suppressVanillaName", "(Lnet/minecraft/entity/Entity;)Z"));
            entry.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(entry);
            return 1;
        }));
        patches.add(new ClassEdits(CHUNK_PROVIDER).edit("unloadChunk", "(II)V", "afterUnloadChunk before return", -1, method -> SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new VarInsnNode(21, 1), new VarInsnNode(21, 2), SlinkyPatches.hook(RENDER_HOOKS, "afterUnloadChunk", "(II)V")))));
        String blockPos = "net/minecraft/util/BlockPos";
        String blockState = "net/minecraft/block/state/IBlockState";
        patches.add(new ClassEdits(WORLD).edit("setBlockState", "(L" + blockPos + ";L" + blockState + ";I)Z", "beforeSetBlock at head", 1, method -> {
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(25, 1), new VarInsnNode(25, 2), SlinkyPatches.hook(RENDER_HOOKS, "beforeSetBlock", "(Lnet/minecraft/world/World;L" + blockPos + ";L" + blockState + ";)V")));
            return 1;
        }).edit("markBlockRangeForRenderUpdate", "(IIIIII)V", "afterInvalidate before return", -1, method -> SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(21, 1), new VarInsnNode(21, 3), SlinkyPatches.hook(RENDER_HOOKS, "afterInvalidate", "(Lnet/minecraft/world/World;II)V")))).edit("updateEntities", "()V", "beforeEntities/afterEntities/abortEntities", -1, method -> {
            LabelNode start = new LabelNode();
            LabelNode end = new LabelNode();
            LabelNode failure = new LabelNode();
            int returns = SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(GAME_HOOKS, "afterEntities", "(Lnet/minecraft/world/World;)V")));
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(GAME_HOOKS, "beforeEntities", "(Lnet/minecraft/world/World;)V"), start));
            method.instructions.add(end);
            method.instructions.add(failure);
            method.instructions.add(SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(GAME_HOOKS, "abortEntities", "(Lnet/minecraft/world/World;)V"), new InsnNode(191)));
            method.tryCatchBlocks.add(new TryCatchBlockNode(start, end, failure, null));
            return returns;
        }).edit("spawnEntityInWorld", "(Lnet/minecraft/entity/Entity;)Z", "ScriptHooks#entityJoin at head", 1, method -> {
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(25, 1), SlinkyPatches.hook(SCRIPT_HOOKS, "entityJoin", "(Lnet/minecraft/world/World;Lnet/minecraft/entity/Entity;)V")));
            return 1;
        }));
        patches.add(new ClassEdits(ENTITY_RENDERER).edit("renderWorldPass", "(IFJ)V", "GlStateManager.clear -> RenderHooks#clearWorld", 2, method -> {
            int count = 0;
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (!SlinkyPatches.isCall(insn, GL_STATE, "clear", "(I)V")) continue;
                method.instructions.set(insn, SlinkyPatches.hook(RENDER_HOOKS, "clearWorld", "(I)V"));
                ++count;
            }
            return count;
        }).edit("updateCameraAndRender", "(FJ)V", "preRender before Display.isActive, endRender scope", 1, method -> {
            int count = 0;
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (!SlinkyPatches.isExternalCall(insn, "org/lwjgl/opengl/Display", "isActive", "()Z")) continue;
                method.instructions.insertBefore(insn, SlinkyPatches.hook(GAME_HOOKS, "preRender", "()V"));
                ++count;
            }
            if (count == 0) {
                return 0;
            }
            SlinkyPatches.scope(method, null, () -> SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "endRender", "()V")));
            return count;
        }).edit("orientCamera", "(F)V", "beginCamera/endCamera scope", -1, method -> SlinkyPatches.scope(method, SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "beginCamera", "()V")), () -> SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "endCamera", "()V")))).edit("getMouseOver", "(F)V", "beginRay/customRay, entity reach, block reach, hitbox border", -1, method -> {
            int count = 0;
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (insn instanceof LdcInsnNode && Double.valueOf(3.0).equals(((LdcInsnNode)insn).cst)) {
                    method.instructions.insert(insn, SlinkyPatches.hook(GAME_HOOKS, "entityReach", "(D)D"));
                    ++count;
                    continue;
                }
                if (SlinkyPatches.isCall(insn, CONTROLLER, "getBlockReachDistance", "()F")) {
                    method.instructions.insert(insn, SlinkyPatches.hook(GAME_HOOKS, "queryReach", "(F)F"));
                    ++count;
                    continue;
                }
                if (!SlinkyPatches.isCall(insn, ENTITY, "getCollisionBorderSize", "()F")) continue;
                method.instructions.insert(insn, SlinkyPatches.hook(GAME_HOOKS, "hitboxBorder", "(F)F"));
                ++count;
            }
            InsnList start = SlinkyPatches.list(new VarInsnNode(23, 1), SlinkyPatches.hook(GAME_HOOKS, "beginRay", "(F)V"), SlinkyPatches.hook(GAME_HOOKS, "customRay", "()Z"));
            start.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(start);
            return count + 1;
        }));
        patches.add(new ClassEdits(RENDER_INFO).edit("updateRenderInfo", "(Lnet/minecraft/entity/player/EntityPlayer;Z)V", "beginRenderInfo/endRenderInfo scope", -1, method -> SlinkyPatches.scope(method, SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "beginRenderInfo", "()V")), () -> SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "endRenderInfo", "()V")))));
        ClassEdits renderManager = new ClassEdits(RENDER_MANAGER);
        renderManager.everyMethodExpected = 6;
        renderManager.everyMethodLabel = "playerViewX/playerViewY writes (2 pitch, 4 yaw)";
        renderManager.everyMethod.add(method -> {
            int count = 0;
            String owner = SlinkyPatches.cls(RENDER_MANAGER);
            String pitch = Mappings.mapField(RENDER_MANAGER, "playerViewX");
            String yaw = Mappings.mapField(RENDER_MANAGER, "playerViewY");
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (!(insn instanceof FieldInsnNode) || insn.getOpcode() != 181) continue;
                FieldInsnNode field = (FieldInsnNode)insn;
                if (!field.owner.equals(owner) || !field.desc.equals("F")) continue;
                String adapter = field.name.equals(pitch) ? "renderViewPitch" : (field.name.equals(yaw) ? "renderViewYaw" : null);
                if (adapter == null) continue;
                method.instructions.insertBefore(insn, SlinkyPatches.hook(GAME_HOOKS, adapter, "(F)F"));
                ++count;
            }
            return count;
        });
        patches.add(renderManager);
        String worldClient = "net/minecraft/client/multiplayer/WorldClient";
        ClassEdits minecraft = new ClassEdits(MINECRAFT).edit("updateDisplay", "()V", "beforeDisplay before Display.update", 1, method -> {
            int count = 0;
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (!SlinkyPatches.isExternalCall(insn, "org/lwjgl/opengl/Display", "update", "()V")) continue;
                method.instructions.insertBefore(insn, SlinkyPatches.hook(GAME_HOOKS, "beforeDisplay", "()V"));
                ++count;
            }
            return count;
        }).edit("shutdownMinecraftApplet", "()V", "shutdown at head", 1, method -> {
            method.instructions.insert(SlinkyPatches.hook(GAME_HOOKS, "shutdown", "()V"));
            return 1;
        }).edit("rightClickMouse", "()V", "beforeInteraction(true)/afterInteraction(true)", -1, method -> SlinkyPatches.interaction(method, true)).edit("clickMouse", "()V", "beforeInteraction(false)/afterInteraction(false)", -1, method -> SlinkyPatches.interaction(method, false)).edit("runTick", "()V", "ClientTickEvent START/END", -1, method -> {
            int returns = SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new InsnNode(3), SlinkyPatches.hook(EVENTS, "clientTick", "(Z)V")));
            method.instructions.insert(SlinkyPatches.list(new InsnNode(4), SlinkyPatches.hook(EVENTS, "clientTick", "(Z)V")));
            return returns;
        }).edit("runGameLoop", "()V", "RenderTickEvent START/END around updateCameraAndRender", 1, method -> {
            int count = 0;
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (!SlinkyPatches.isCall(insn, ENTITY_RENDERER, "updateCameraAndRender", "(FJ)V")) continue;
                method.instructions.insertBefore(insn, SlinkyPatches.list(new InsnNode(4), SlinkyPatches.hook(EVENTS, "renderTick", "(Z)V")));
                method.instructions.insert(insn, SlinkyPatches.list(new InsnNode(3), SlinkyPatches.hook(EVENTS, "renderTick", "(Z)V")));
                ++count;
            }
            return count;
        }).edit("loadWorld", "(L" + worldClient + ";Ljava/lang/String;)V", "WorldEvent.Unload at head", 1, method -> {
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(EVENTS, "loadWorld", "(Lnet/minecraft/client/Minecraft;)V")));
            return 1;
        });
        minecraft.everyMethodExpected = 3;
        minecraft.everyMethodLabel = "Keyboard.next/Mouse.next event-loop redirects + GameHooks#clickPhase before the attack-click loops (runTick, or OptiFine runInputTick)";
        minecraft.everyMethod.add(method -> SlinkyPatches.clickPhase(method));
        minecraft.everyMethod.add(method -> SlinkyPatches.redirectInputLoop(method, "org/lwjgl/input/Keyboard", "next", "()Z", EVENTS, "keyboardNext"));
        minecraft.everyMethod.add(method -> SlinkyPatches.redirectInputLoop(method, "org/lwjgl/input/Mouse", "next", "()Z", EVENTS, "mouseNext"));
        minecraft.edit("displayGuiScreen", "(Lnet/minecraft/client/gui/GuiScreen;)V", "ScriptHooks#guiOpen at head", 1, method -> {
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 1), SlinkyPatches.hook(SCRIPT_HOOKS, "guiOpen", "(Lnet/minecraft/client/gui/GuiScreen;)V")));
            return 1;
        });
        patches.add(minecraft);
        patches.add(new ClassEdits(CONTROLLER).edit("updateController", "()V", "updateController before return", -1, method -> SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "updateController", "()V")))).edit("attackEntity", "(Lnet/minecraft/entity/player/EntityPlayer;Lnet/minecraft/entity/Entity;)V", "attackEntity at head (attack timestamp)", 1, method -> {
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 2), SlinkyPatches.hook(GAME_HOOKS, "attackEntity", "(Lnet/minecraft/entity/Entity;)V")));
            return 1;
        }));
        String packet = "net/minecraft/network/Packet";
        patches.add(new ClassEdits(NETWORK).edit("sendPacket", "(L" + packet + ";)V", "beforeSend at head (cancellable)", 1, method -> {
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(25, 1), SlinkyPatches.hook(GAME_HOOKS, "beforeSend", "(Lnet/minecraft/network/NetworkManager;L" + packet + ";)Z"));
            entry.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(entry);
            return 1;
        }));
        patches.add(new ClassEdits(ENTITY).edit("setAngles", "(FF)V", "mouseAngles at head (cancellable)", 1, method -> {
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(23, 1), new VarInsnNode(23, 2), SlinkyPatches.hook(GAME_HOOKS, "mouseAngles", "(Lnet/minecraft/entity/Entity;FF)Z"));
            entry.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(entry);
            return 1;
        }).edit("moveFlying", "(FFF)V", "beforeMoveFlying/afterMoveFlying", -1, method -> {
            int local = method.maxLocals++;
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(23, 1), new VarInsnNode(23, 2), new VarInsnNode(23, 3), SlinkyPatches.hook(GAME_HOOKS, "beforeMoveFlying", "(Lnet/minecraft/entity/Entity;FFF)Ldev/slinky/client/SemanticEvent;"), new VarInsnNode(58, local));
            String[] fields = new String[]{"sideways", "forward", "factor"};
            for (int i = 1; i <= 3; ++i) {
                entry.add(new VarInsnNode(25, local));
                entry.add(new FieldInsnNode(180, EVENT, fields[i - 1], "F"));
                entry.add(new VarInsnNode(56, i));
            }
            int returns = SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new VarInsnNode(25, 0), new VarInsnNode(25, local), SlinkyPatches.hook(GAME_HOOKS, "afterMoveFlying", "(Lnet/minecraft/entity/Entity;Ldev/slinky/client/SemanticEvent;)V")));
            method.instructions.insert(entry);
            return returns;
        }).edit("moveEntity", "(DDD)V", "isSneaking -> GameHooks#safeWalk (first call)", 1, method -> {
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (!SlinkyPatches.isCall(insn, ENTITY, "isSneaking", "()Z")) continue;
                method.instructions.set(insn, SlinkyPatches.hook(GAME_HOOKS, "safeWalk", "(Lnet/minecraft/entity/Entity;)Z"));
                return 1;
            }
            return 0;
        }));
        patches.add(new ClassEdits(PLAYER).edit("swingItem", "()V", "return after super.swingItem() for GameHooks#baseSwing", 1, method -> {
            String name = Mappings.mapMethod(PLAYER, "swingItem", "()V");
            int count = 0;
            for (AbstractInsnNode insn : method.instructions.toArray()) {
                if (insn.getOpcode() != 183 || !((MethodInsnNode)insn).name.equals(name) || !((MethodInsnNode)insn).desc.equals("()V")) continue;
                InsnList after = SlinkyPatches.list(SlinkyPatches.hook(GAME_HOOKS, "baseSwingOnly", "()Z"));
                after.add(SlinkyPatches.returnIfTrue());
                method.instructions.insert(insn, after);
                ++count;
            }
            return count;
        }).edit("sendChatMessage", "(Ljava/lang/String;)V", "client command at head (cancellable)", 1, method -> {
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 1), SlinkyPatches.hook(EVENTS, "sendChatMessage", "(Ljava/lang/String;)Z"));
            entry.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(entry);
            return 1;
        }).edit("onUpdate", "()V", "ScriptHooks#playerUpdate at head (B4-compatible onPreUpdate timing)", 1, method -> {
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(SCRIPT_HOOKS, "playerUpdate", "(Lnet/minecraft/client/entity/EntityPlayerSP;)V")));
            return 1;
        }).edit("onUpdateWalkingPlayer", "()V", "ScriptHooks#preMotion at head, #postMotion before returns", -1, method -> {
            int returns = SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(SCRIPT_HOOKS, "postMotion", "(Lnet/minecraft/client/entity/EntityPlayerSP;)V")));
            method.instructions.insert(SlinkyPatches.list(new VarInsnNode(25, 0), SlinkyPatches.hook(SCRIPT_HOOKS, "preMotion", "(Lnet/minecraft/client/entity/EntityPlayerSP;)V")));
            return returns + 1;
        }));
        patches.add(new ClassEdits("net/minecraft/util/MovementInputFromOptions").edit("updatePlayerMoveState", "()V", "ScriptHooks#prePlayerInput/#postPlayerInput before returns", -1, method -> SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(SlinkyPatches.hook(SCRIPT_HOOKS, "prePlayerInput", "()V"), SlinkyPatches.hook(SCRIPT_HOOKS, "postPlayerInput", "()V")))));
        patches.add(new ClassEdits(GUI_SCREEN).edit("handleInput", "()V", "handleKeyboardInput -> ClientEventBridge#handleKeyboardInput", 1, method -> SlinkyPatches.redirectSelfCall(method, "handleKeyboardInput")).edit("handleInput", "()V", "handleMouseInput -> ClientEventBridge#handleMouseInput", 1, method -> SlinkyPatches.redirectSelfCall(method, "handleMouseInput")));
        patches.add(new ClassEdits("net/minecraft/client/network/NetHandlerPlayClient").edit("onDisconnect", "(Lnet/minecraft/util/IChatComponent;)V", "disconnect at head", 1, method -> {
            method.instructions.insert(SlinkyPatches.hook(EVENTS, "disconnect", "()V"));
            return 1;
        }).edit("handleChat", "(Lnet/minecraft/network/play/server/S02PacketChat;)V", "ScriptHooks#chatReceived at head (cancellable)", 1, method -> {
            InsnList entry = SlinkyPatches.list(new VarInsnNode(25, 1), SlinkyPatches.hook(SCRIPT_HOOKS, "chatReceived", "(Lnet/minecraft/network/play/server/S02PacketChat;)Z"));
            entry.add(SlinkyPatches.returnIfTrue());
            method.instructions.insert(entry);
            return 1;
        }));
        patches.add(new ClassEdits("net/minecraftforge/fml/common/network/handshake/FMLHandshakeMessage$ModList").edit("<init>", "(Ljava/util/List;)V", "strip hidden mods from modTags before return", -1, method -> SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new VarInsnNode(25, 0), new FieldInsnNode(180, "net/minecraftforge/fml/common/network/handshake/FMLHandshakeMessage$ModList", "modTags", "Ljava/util/Map;"), SlinkyPatches.hook(GAME_HOOKS, "filterModList", "(Ljava/util/Map;)V")))));
        return patches;
    }

    private static int interaction(MethodNode method, boolean use) {
        int returns = SlinkyPatches.beforeReturns(method, () -> SlinkyPatches.list(new InsnNode(use ? 4 : 3), SlinkyPatches.hook(GAME_HOOKS, "afterInteraction", "(Z)V")));
        InsnList start = SlinkyPatches.list(new InsnNode(use ? 4 : 3), SlinkyPatches.hook(GAME_HOOKS, "beforeInteraction", "(Z)Z"));
        start.add(SlinkyPatches.returnIfTrue());
        method.instructions.insert(start);
        return returns;
    }

    private static int redirectSelfCall(MethodNode method, String name) {
        int count = 0;
        for (AbstractInsnNode insn : method.instructions.toArray()) {
            if (!SlinkyPatches.isCall(insn, GUI_SCREEN, name, "()V")) continue;
            method.instructions.set(insn, SlinkyPatches.hook(EVENTS, name, "(Lnet/minecraft/client/gui/GuiScreen;)V"));
            ++count;
        }
        return count;
    }

    public static final class MethodEdit {
        public final String name;
        public final String desc;
        public final String label;
        public final int expected;
        final Edit edit;

        MethodEdit(String name, String desc, String label, int expected, Edit edit) {
            this.name = name;
            this.desc = desc;
            this.label = label;
            this.expected = expected;
            this.edit = edit;
        }

        public int apply(MethodNode method) {
            return this.edit.apply(method);
        }

        public String describe() {
            return this.name + this.desc + " " + this.label;
        }
    }

    static interface InsnFactory {
        public InsnList create();
    }

    public static interface Edit {
        public int apply(MethodNode var1);
    }

    public static final class ClassEdits {
        public final String target;
        public final List<MethodEdit> edits = new ArrayList<MethodEdit>();
        final List<Edit> everyMethod = new ArrayList<Edit>();
        int everyMethodExpected;
        String everyMethodLabel;

        ClassEdits(String target) {
            this.target = target;
        }

        public String getRuntimeTarget() {
            return Mappings.mapClass(this.target);
        }

        ClassEdits edit(String name, String desc, String label, int expected, Edit edit) {
            this.edits.add(new MethodEdit(name, desc, label, expected, edit));
            return this;
        }

        public MethodNode find(ClassNode node, MethodEdit edit) {
            String name = Mappings.mapMethod(this.target, edit.name, edit.desc);
            String desc = Mappings.mapDescriptor(edit.desc);
            for (Object entry : node.methods) {
                MethodNode method = (MethodNode)entry;
                if (!method.name.equals(name) || !method.desc.equals(desc)) continue;
                return method;
            }
            return null;
        }

        public int applyEveryMethod(ClassNode node) {
            int points = 0;
            for (Edit edit : this.everyMethod) {
                for (Object entry : node.methods) {
                    points += edit.apply((MethodNode)entry);
                }
            }
            return points;
        }

        public int getEveryMethodExpected() {
            return this.everyMethodExpected;
        }

        public String getEveryMethodLabel() {
            return this.everyMethodLabel;
        }

        public boolean hasEveryMethodEdits() {
            return !this.everyMethod.isEmpty();
        }
    }
}

