from decimal import Decimal, ROUND_DOWN, localcontext
from types import MappingProxyType

PRICING_VERSION = "experimental-2026.12-v1"

D = Decimal

CENT = D("0.01")
BASE_COMPUTE_RATE = D("0.10")
AVAILABILITY_FACTOR = D("0.10")

STORAGE_IDLE_RATE = D("0.0001")
STORAGE_USAGE_RATE = D("0.0010")

WEIGHTS = MappingProxyType({
    "GPU_HPC": D("12"),
    "GPU_DEDICATED": D("8"),
    "CPU_SERVER": D("4"),
    "CPU_DESKTOP": D("3"),
    "CPU_MOBILE": D("1.5"),
    "NPU": D("1"),
})

MAX_UNITS = D("1000000000")
MAX_WALLET = D("999999999999.99")


def quantity(value):
    if isinstance(value, (bool, float)):
        raise ValueError("Use exact decimal quantities")

    try:
        number = D(value)
    except Exception as exc:
        raise ValueError("Invalid quantity") from exc

    if not number.is_finite():
        raise ValueError("Non-finite quantity")

    if number < 0 or number > MAX_UNITS:
        raise ValueError("Quantity outside allowed range")

    if number.as_tuple().exponent < -12:
        raise ValueError("Excessive decimal precision")

    return number


def compute_reward(resource, normalized_units, mode="execution"):
    if resource not in WEIGHTS:
        raise ValueError("Unknown resource category")

    units = quantity(normalized_units)

    if mode not in {"execution", "availability"}:
        raise ValueError("Unknown compute mode")

    with localcontext() as ctx:
        ctx.prec = 50

        reward = units * BASE_COMPUTE_RATE * WEIGHTS[resource]

        if mode == "availability":
            reward *= AVAILABILITY_FACTOR

        return reward


def storage_reward(reserved_gib, used_gib, hours):
    reserved = quantity(reserved_gib)
    used = quantity(used_gib)
    duration = quantity(hours)

    if used > reserved:
        raise ValueError("Usage exceeds reservation")

    if duration > D("24"):
        raise ValueError("Metering interval exceeds 24 hours")

    with localcontext() as ctx:
        ctx.prec = 50

        idle = reserved - used

        return (
            idle * STORAGE_IDLE_RATE
            + used * STORAGE_USAGE_RATE
        ) * duration


def wallet_amount(accrued):
    amount = quantity(accrued)

    with localcontext() as ctx:
        ctx.prec = 50

        payable = amount.quantize(CENT, rounding=ROUND_DOWN)
        remainder = amount - payable

    if payable > MAX_WALLET:
        raise ValueError("Wallet precision exceeded")

    return payable, remainder


def settlement(reserved, actual):
    reserved = quantity(reserved)
    actual = quantity(actual)

    if reserved != reserved.quantize(CENT):
        raise ValueError("Reservation must use wallet precision")

    if actual != actual.quantize(CENT):
        raise ValueError("Settlement must use wallet precision")

    if actual > reserved:
        raise ValueError("Actual charge exceeds reservation")

    return {
        "reserved": reserved,
        "charged": actual,
        "refund": reserved - actual,
    }
