package harness;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.ArrayList;
import java.util.List;
import jdk.internal.org.objectweb.asm.ClassReader;
import jdk.internal.org.objectweb.asm.ClassVisitor;
import jdk.internal.org.objectweb.asm.ClassWriter;
import jdk.internal.org.objectweb.asm.MethodVisitor;
import jdk.internal.org.objectweb.asm.Opcodes;

/**
 * Starts Run with every System.nanoTime() and currentTimeMillis() replaced by Clock, also inside NextFTC, Ivy and
 * Kotlin. That way the loops take exactly as long as on the page, however fast this computer is.
 */
public final class Launcher extends URLClassLoader {
    private Launcher(URL[] urls) { super(urls, ClassLoader.getPlatformClassLoader()); }

    @Override
    protected Class<?> findClass(String name) throws ClassNotFoundException {
        String path = name.replace('.', '/') + ".class";
        try (InputStream in = getResourceAsStream(path)) {
            if (in == null) throw new ClassNotFoundException(name);
            byte[] bytes = in.readAllBytes();
            if (!name.equals("harness.Clock")) bytes = withTestClock(bytes);
            return defineClass(name, bytes, 0, bytes.length);
        } catch (IOException e) {
            throw new ClassNotFoundException(name, e);
        }
    }

    private static byte[] withTestClock(byte[] bytes) {
        ClassWriter writer = new ClassWriter(0);
        new ClassReader(bytes).accept(new ClassVisitor(Opcodes.ASM8, writer) {
            @Override
            public MethodVisitor visitMethod(int access, String name, String descriptor, String signature, String[] exceptions) {
                return new MethodVisitor(Opcodes.ASM8, super.visitMethod(access, name, descriptor, signature, exceptions)) {
                    @Override
                    public void visitMethodInsn(int opcode, String owner, String name, String descriptor, boolean isInterface) {
                        boolean time = owner.equals("java/lang/System") && (name.equals("nanoTime") || name.equals("currentTimeMillis"));
                        super.visitMethodInsn(opcode, time ? "harness/Clock" : owner, name, descriptor, isInterface);
                    }
                };
            }
        }, 0);
        return writer.toByteArray();
    }

    public static void main(String[] args) throws Exception {
        List<URL> urls = new ArrayList<>();
        for (String entry : System.getProperty("java.class.path").split(File.pathSeparator)) urls.add(new File(entry).toURI().toURL());
        try (Launcher loader = new Launcher(urls.toArray(new URL[0]))) {
            loader.loadClass("harness.Run").getMethod("main", String[].class).invoke(null, (Object) args);
        }
    }
}
