"""游客模式演示数据。"""

from datetime import date
from decimal import Decimal

from django.utils import timezone

from analytics.queries import summarize_groups


def demo_maturity_summary():
    """提供标明为演示的未来六个月到期分布。"""
    today = timezone.localdate()
    values = (40000, 200000, 100000, 150000, 0, 250000)
    counts = (1, 2, 1, 2, 0, 2)
    rows = []
    for index, amount in enumerate(values):
        year, month = divmod(today.year * 12 + today.month - 1 + index, 12)
        rows.append({
            'month': date(year, month + 1, 1).strftime('%Y-%m'),
            'total_amount': Decimal(amount),
            'record_count': counts[index],
        })
    return rows


# 单条演示资产同时归属成员、银行和类别。金额单位为万元。
_DEMO_MEMBERS = {"zhangsan": "张三", "lisi": "李四", "wangwu": "王五"}
_DEMO_ASSETS = (
    ("zhangsan", "ICBC", "SAVINGS", 5),
    ("zhangsan", "ABC", "SAVINGS", 25),
    ("zhangsan", "ICBC", "CURRENT", 4),
    ("zhangsan", "CCB", "CURRENT", 11),
    ("zhangsan", "ICBC", "WEALTH_MANAGEMENT", 8),
    ("zhangsan", "ICBC", "FUND", 5),
    ("lisi", "CCB", "SAVINGS", 4),
    ("lisi", "BOC", "SAVINGS", 21),
    ("lisi", "ICBC", "CURRENT", 10),
    ("lisi", "ICBC", "WEALTH_MANAGEMENT", 7),
    ("lisi", "ICBC", "FUND", 3),
    ("wangwu", "CCB", "SAVINGS", 13),
    ("wangwu", "CCB", "CURRENT", 7),
    ("wangwu", "ABC", "WEALTH_MANAGEMENT", 3),
    ("wangwu", "BOC", "FUND", 2),
)


def summarize_demo(params):
    owner = params.get("legacy_owner")
    category = params.get("category")
    bank = params.get("bank")
    unclassified = params.get("unclassified") in ("bank", "category")
    data = summarize_groups(
        {
            "user_id": None,
            "account_username": "",
            "account_name": _DEMO_MEMBERS[member],
            "legacy_owner": member,
            "bank": asset_bank,
            "category": asset_category,
            "savings_status": "ACTIVE",
            "total_amount": Decimal(amount) * 10000,
            "record_count": 1,
        }
        for member, asset_bank, asset_category, amount in _DEMO_ASSETS
        if not unclassified and (owner is None or member == owner)
        and (not bank or asset_bank == bank)
        and (not category or asset_category == category)
    )
    data["maturity_summary"] = (
        [] if owner is not None or bank or category or unclassified
        else demo_maturity_summary()
    )
    return data
