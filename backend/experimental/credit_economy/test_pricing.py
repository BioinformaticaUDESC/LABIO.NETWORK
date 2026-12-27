from decimal import Decimal as D
import pytest

from pricing import (
    compute_reward,
    storage_reward,
    wallet_amount,
    settlement,
    WEIGHTS,
)


@pytest.mark.parametrize("resource,expected", [
    ("GPU_HPC", "1.20"),
    ("GPU_DEDICATED", "0.80"),
    ("CPU_SERVER", "0.40"),
    ("CPU_DESKTOP", "0.30"),
    ("CPU_MOBILE", "0.15"),
    ("NPU", "0.10"),
])
def test_compute_categories(resource, expected):
    assert compute_reward(resource, "1") == D(expected)


def test_gpu_cpu_npu_priority():
    assert (
        compute_reward("GPU_HPC", "1")
        > compute_reward("CPU_SERVER", "1")
        > compute_reward("NPU", "1")
    )


def test_availability_discount():
    assert compute_reward(
        "GPU_HPC", "1", "availability"
    ) == D("0.12")


def test_storage_idle():
    assert storage_reward("100", "0", "24") == D("0.24")


def test_storage_full():
    assert storage_reward("100", "100", "24") == D("2.40")


def test_storage_partial():
    assert storage_reward("100", "50", "24") == D("1.32")


def test_no_double_storage_reward():
    assert storage_reward("100", "100", "1") == D("0.10")


def test_wallet_precision():
    assert wallet_amount("1.239") == (D("1.23"), D("0.009"))


def test_subcent_accumulation():
    assert wallet_amount("0.009") == (D("0.00"), D("0.009"))


def test_accumulated_credit():
    assert wallet_amount("0.009" + "0") == (
        D("0.00"), D("0.0090")
    )
    assert wallet_amount(D("0.009") + D("0.001")) == (
        D("0.01"), D("0")
    )


def test_refund():
    result = settlement("10.00", "6.75")
    assert result["refund"] == D("3.25")


def test_full_refund():
    assert settlement("10.00", "0")["refund"] == D("10")


def test_no_overcharge():
    with pytest.raises(ValueError):
        settlement("10", "11")


def test_fractional_wallet_charge():
    with pytest.raises(ValueError):
        settlement("10", "1.001")


@pytest.mark.parametrize("value", [
    "-1", "NaN", "Infinity", "-Infinity",
    "1000000001", "0.0000000000001",
    0.1, True,
])
def test_invalid_quantities(value):
    with pytest.raises(ValueError):
        compute_reward("CPU_SERVER", value)


def test_invalid_resource():
    with pytest.raises(ValueError):
        compute_reward("UNKNOWN", "1")


def test_invalid_mode():
    with pytest.raises(ValueError):
        compute_reward("CPU_SERVER", "1", "invalid")


def test_storage_overcommit():
    with pytest.raises(ValueError):
        storage_reward("10", "11", "1")


def test_invalid_interval():
    with pytest.raises(ValueError):
        storage_reward("10", "5", "25")


def test_immutable_pricing():
    with pytest.raises(TypeError):
        WEIGHTS["GPU_HPC"] = D("1000")
