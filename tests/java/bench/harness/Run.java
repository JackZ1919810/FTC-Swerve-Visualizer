package harness;

import java.io.PrintStream;
import java.lang.reflect.Constructor;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Runs one exported auto on the RobotModel and writes where the robot was in every loop. */
public final class Run {
    private Run() {}

    /** args: OpMode class, package of the robot code, robot class or "-", file with the robot's numbers, output file */
    public static void main(String[] args) throws Exception {
        Map<String, Double> numbers = new HashMap<>();
        for (String line : Files.readAllLines(Paths.get(args[3]))) {
            String[] parts = line.trim().split(" ");
            if (parts.length == 2) numbers.put(parts[0], Double.valueOf(parts[1]));
        }
        RobotModel robot = new RobotModel(numbers);
        Class<?> constants = Class.forName(args[1] + ".constants.DrivetrainConstants");
        double[] offsets = new double[4];
        String[] names = {"LEFT_FRONT_OFFSET", "RIGHT_FRONT_OFFSET", "LEFT_REAR_OFFSET", "RIGHT_REAR_OFFSET"};
        for (int i = 0; i < 4; i++) offsets[i] = constants.getField(names[i]).getDouble(null);
        Devices.connect(robot, offsets, TestOpMode.HARDWARE.devices);

        double dt = numbers.get("loopMs") / 1000;
        long start = Clock.nanoTime();
        long loopNanos = Math.round(dt * 1e9);
        int most = numbers.get("loops").intValue() + 200;

        Constructor<?> constructor = Class.forName(args[0]).getConstructors()[0];
        TestOpMode opMode = (TestOpMode) (args[2].equals("-") ? constructor.newInstance()
                : constructor.newInstance(Class.forName(args[2]).getConstructor().newInstance()));
        opMode.testInit();
        opMode.testStart();
        try (PrintStream out = new PrintStream(args[4])) {
            for (int loop = 0; loop < most; loop++) {
                Clock.set(start + loop * loopNanos);
                boolean running = opMode.testLoop();
                out.printf(Locale.US, "%.9f %.9f %.9f%n", robot.x / 0.0254, robot.y / 0.0254, robot.heading);
                if (!running) break;
                robot.step(dt);
            }
        }
        opMode.testStop();
    }
}
