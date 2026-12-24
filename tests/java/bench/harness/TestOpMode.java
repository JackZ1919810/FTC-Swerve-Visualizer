package harness;

import com.qualcomm.robotcore.hardware.HardwareMap;

/** What both stand-in OpMode classes offer the test. */
public interface TestOpMode {
    HardwareMap HARDWARE = new HardwareMap();

    void testInit();
    void testStart();

    /** One loop. False after the last command has ended. */
    boolean testLoop();
    void testStop();
}
