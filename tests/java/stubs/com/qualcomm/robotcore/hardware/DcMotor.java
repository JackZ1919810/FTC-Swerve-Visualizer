package com.qualcomm.robotcore.hardware;

public interface DcMotor extends DcMotorSimple {
    enum RunMode { RUN_WITHOUT_ENCODER }
    enum ZeroPowerBehavior { BRAKE, FLOAT }

    void setMode(RunMode mode);
    void setZeroPowerBehavior(ZeroPowerBehavior behavior);
}
