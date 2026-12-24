package com.qualcomm.hardware.lynx;

import com.qualcomm.robotcore.hardware.I2cDeviceSynchSimple;

public class LynxI2cDeviceSynch implements I2cDeviceSynchSimple {
    public enum BusSpeed { STANDARD_100K, FAST_400K }

    public void setBusSpeed(BusSpeed speed) {}
}
