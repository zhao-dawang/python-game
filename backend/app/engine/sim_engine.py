"""Canonical pure-Python simulation & AST grading engine for PyBot Quest.

Single source of truth shared between:
1. Frontend Pyodide Web Worker (imported directly as raw text at Vite build time)
2. Backend FastAPI server (imported directly to verify 50 curriculum levels and
   deterministically gate AI-generated workshop levels)

IMPORTANT: Standard library imports ONLY so this module runs identically in
CPython 3.13 and browser Pyodide WebAssembly without external dependencies.
"""

from __future__ import annotations

import ast
import copy
import json
import math
import re
import reprlib
import sys
import types
from typing import Any


# ---------------------------------------------------------------------------
# Custom domain exceptions
# ---------------------------------------------------------------------------


class PyBotError(Exception):
    """Base error raised by the PyBot simulation runtime."""


class PyBotSecurityError(PyBotError):
    """Raised when user code attempts forbidden imports or unsafe builtins."""


class PyBotLoopLimitError(PyBotError):
    """Raised when loop tick counter exceeds the safe cap (infinite loop guard)."""


class PyBotActionLimitError(PyBotError):
    """Raised when robot actions exceed max_actions."""


class PyBotCollisionError(PyBotError):
    """Raised when PyBot moves out of bounds or hits a wall/hazard."""


class PyBotEnergyError(PyBotError):
    """Raised when PyBot runs out of energy while attempting an action."""


class PyBotActionError(PyBotError):
    """Raised when an invalid workshop action is attempted."""


# ---------------------------------------------------------------------------
# Sandbox security policy & AST instrumentation
# ---------------------------------------------------------------------------

ALLOWED_IMPORTS = {"json", "math", "re", "typing"}

FORBIDDEN_NAMES = {
    "eval",
    "exec",
    "compile",
    "__import__",
    "open",
    "input",
    "breakpoint",
    "globals",
    "locals",
    "vars",
    "dir",
    "getattr",
    "setattr",
    "delattr",
    "memoryview",
    "help",
}

FORBIDDEN_ATTRS = {
    "gi_frame",
    "gi_code",
    "gi_yieldfrom",
    "cr_frame",
    "cr_code",
    "ag_frame",
    "ag_code",
    "f_back",
    "f_globals",
    "f_builtins",
    "f_locals",
    "f_code",
    "tb_frame",
    "tb_next",
    "func_globals",
    "func_code",
    "codecs",
    "enum",
    "sys",
    "os",
    "builtins",
    "format",
    "format_map",
}

ALLOWED_DUNDER_ATTRS = {
    "__init__",
    "__str__",
    "__repr__",
    "__len__",
    "__iter__",
    "__next__",
    "__getitem__",
    "__eq__",
}

DIRECTIONS = ("N", "E", "S", "W")
DIR_DELTAS = {
    "N": (0, -1),
    "E": (1, 0),
    "S": (0, 1),
    "W": (-1, 0),
}


def _build_safe_modules() -> dict[str, Any]:
    """Expose minimal safe namespaces instead of raw stdlib modules (prevents .sys/.codecs/.enum leaks)."""
    safe_json = types.SimpleNamespace(
        loads=json.loads,
        dumps=json.dumps,
        JSONDecodeError=json.JSONDecodeError,
    )
    safe_math = types.SimpleNamespace(
        sqrt=math.sqrt,
        floor=math.floor,
        ceil=math.ceil,
        fabs=math.fabs,
        pi=math.pi,
        e=math.e,
    )
    safe_re = types.SimpleNamespace(
        search=re.search,
        match=re.match,
        findall=re.findall,
        sub=re.sub,
        split=re.split,
        IGNORECASE=re.IGNORECASE,
    )
    safe_typing = types.SimpleNamespace(
        Any=Any,
        List=list,
        Dict=dict,
        Tuple=tuple,
        Set=set,
        Optional=Any,
    )
    return {
        "json": safe_json,
        "math": safe_math,
        "re": safe_re,
        "typing": safe_typing,
    }


class _SafetyAndBadgeVisitor(ast.NodeVisitor):
    """Validates user AST against sandbox rules and records Python syntax badges."""

    def __init__(self) -> None:
        self.badges: dict[str, bool] = {
            "has_for": False,
            "has_while": False,
            "has_if": False,
            "has_elif_else": False,
            "has_fstring": False,
            "has_listcomp": False,
            "has_def": False,
            "has_try_except": False,
            "has_class": False,
            "has_type_hints": False,
            "has_yield": False,
        }

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            root_mod = alias.name.split(".")[0]
            if root_mod not in ALLOWED_IMPORTS:
                raise PyBotSecurityError(
                    f"沙箱安全拦截：不允许导入模块 '{alias.name}'（仅支持 {', '.join(sorted(ALLOWED_IMPORTS))}）"
                )
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        root_mod = (node.module or "").split(".")[0]
        if root_mod not in ALLOWED_IMPORTS:
            raise PyBotSecurityError(
                f"沙箱安全拦截：不允许从 '{node.module}' 导入模块（仅支持 {', '.join(sorted(ALLOWED_IMPORTS))}）"
            )
        self.generic_visit(node)

    def visit_Name(self, node: ast.Name) -> None:
        if node.id in FORBIDDEN_NAMES:
            raise PyBotSecurityError(
                f"沙箱安全拦截：出于安全保护，禁止引用内置符号 '{node.id}'"
            )
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call) -> None:
        if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_NAMES:
            raise PyBotSecurityError(
                f"沙箱安全拦截：出于安全保护，禁止调用内置函数 '{node.func.id}()'"
            )
        self.generic_visit(node)

    def visit_Attribute(self, node: ast.Attribute) -> None:
        if node.attr in FORBIDDEN_ATTRS:
            raise PyBotSecurityError(
                f"沙箱安全拦截：禁止访问受保护内部属性 '{node.attr}'"
            )
        if node.attr.startswith("_") and node.attr not in ALLOWED_DUNDER_ATTRS:
            raise PyBotSecurityError(
                f"沙箱安全拦截：禁止访问私有或受保护属性 '{node.attr}'"
            )
        self.generic_visit(node)

    def visit_For(self, node: ast.For) -> None:
        self.badges["has_for"] = True
        self.generic_visit(node)

    def visit_While(self, node: ast.While) -> None:
        self.badges["has_while"] = True
        self.generic_visit(node)

    def visit_If(self, node: ast.If) -> None:
        self.badges["has_if"] = True
        branch = node
        # CPython represents an elif as an If inside orelse at the same
        # indentation. A separate nested if inside else has a larger offset.
        while (
            len(branch.orelse) == 1
            and isinstance(child := branch.orelse[0], ast.If)
            and child.col_offset == node.col_offset
        ):
            branch = child
        if branch is not node and branch.orelse:
            self.badges["has_elif_else"] = True
        self.generic_visit(node)

    def visit_JoinedStr(self, node: ast.JoinedStr) -> None:
        self.badges["has_fstring"] = True
        self.generic_visit(node)

    def visit_ListComp(self, node: ast.ListComp) -> None:
        self.badges["has_listcomp"] = True
        self.generic_visit(node)

    def visit_DictComp(self, node: ast.DictComp) -> None:
        self.badges["has_listcomp"] = True
        self.generic_visit(node)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self.badges["has_def"] = True
        if node.returns is not None or any(
            a.annotation is not None
            for a in (*node.args.args, *node.args.kwonlyargs, *node.args.posonlyargs)
        ):
            self.badges["has_type_hints"] = True
        self.generic_visit(node)

    def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
        self.badges["has_type_hints"] = True
        self.generic_visit(node)

    def visit_Try(self, node: ast.Try) -> None:
        if node.handlers:
            self.badges["has_try_except"] = True
        self.generic_visit(node)

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        self.badges["has_class"] = True
        self.generic_visit(node)

    def visit_Yield(self, node: ast.Yield) -> None:
        self.badges["has_yield"] = True
        self.generic_visit(node)

    def visit_YieldFrom(self, node: ast.YieldFrom) -> None:
        self.badges["has_yield"] = True
        self.generic_visit(node)


class _LoopTickInstrumenter(ast.NodeTransformer):
    """Injects loop/comprehension tick guards and wraps `**` / `**=` to block CPU/RAM DoS."""

    def _make_tick_stmt(self, lineno: int) -> ast.Expr:
        call = ast.Expr(
            value=ast.Call(
                func=ast.Name(id="_pybot_tick", ctx=ast.Load()),
                args=[ast.Constant(value=lineno)],
                keywords=[],
            )
        )
        call.lineno = lineno
        call.col_offset = 0
        return call

    def _make_tick_expr(self, lineno: int) -> ast.Call:
        call = ast.Call(
            func=ast.Name(id="_pybot_tick_expr", ctx=ast.Load()),
            args=[ast.Constant(value=lineno)],
            keywords=[],
        )
        call.lineno = lineno
        call.col_offset = 0
        return call

    def _guard_generators(self, generators: list[ast.comprehension], lineno: int) -> None:
        for gen in generators:
            gen.ifs.insert(0, self._make_tick_expr(lineno))

    def visit_For(self, node: ast.For) -> ast.AST:
        self.generic_visit(node)
        node.body.insert(0, self._make_tick_stmt(getattr(node, "lineno", 1)))
        return node

    def visit_While(self, node: ast.While) -> ast.AST:
        self.generic_visit(node)
        node.body.insert(0, self._make_tick_stmt(getattr(node, "lineno", 1)))
        return node

    def visit_ListComp(self, node: ast.ListComp) -> ast.AST:
        self.generic_visit(node)
        self._guard_generators(node.generators, getattr(node, "lineno", 1))
        return node

    def visit_DictComp(self, node: ast.DictComp) -> ast.AST:
        self.generic_visit(node)
        self._guard_generators(node.generators, getattr(node, "lineno", 1))
        return node

    def visit_SetComp(self, node: ast.SetComp) -> ast.AST:
        self.generic_visit(node)
        self._guard_generators(node.generators, getattr(node, "lineno", 1))
        return node

    def visit_GeneratorExp(self, node: ast.GeneratorExp) -> ast.AST:
        self.generic_visit(node)
        self._guard_generators(node.generators, getattr(node, "lineno", 1))
        return node

    def visit_BinOp(self, node: ast.BinOp) -> ast.AST:
        self.generic_visit(node)
        if isinstance(node.op, ast.Pow):
            return ast.copy_location(
                ast.Call(
                    func=ast.Name(id="_pybot_pow", ctx=ast.Load()),
                    args=[node.left, node.right],
                    keywords=[],
                ),
                node,
            )
        return node

    def visit_AugAssign(self, node: ast.AugAssign) -> ast.AST:
        self.generic_visit(node)
        if isinstance(node.op, ast.Pow):
            load_target = copy.deepcopy(node.target)
            load_target.ctx = ast.Load()
            return ast.copy_location(
                ast.Assign(
                    targets=[node.target],
                    value=ast.Call(
                        func=ast.Name(id="_pybot_pow", ctx=ast.Load()),
                        args=[load_target, node.value],
                        keywords=[],
                    ),
                ),
                node,
            )
        return node


def validate_and_instrument_code(
    code: str, max_ticks: int = 2000
) -> tuple[ast.Module, dict[str, bool]]:
    """Parse, validate safety, extract syntax badges, and inject loop/power guards."""
    _ = max_ticks
    tree = ast.parse(code, filename="<user_code>", mode="exec")
    visitor = _SafetyAndBadgeVisitor()
    visitor.visit(tree)
    instrumented = _LoopTickInstrumenter().visit(tree)
    ast.fix_missing_locations(instrumented)
    return instrumented, visitor.badges


# ---------------------------------------------------------------------------
# Friendly Chinese error translator
# ---------------------------------------------------------------------------


def translate_python_error(
    exc_type: str, message: str, lineno: int | None = None
) -> dict[str, Any]:
    """Translate Python / PyBot exceptions into beginner-friendly plain Chinese."""
    line_prefix = f"第 {lineno} 行：" if lineno else ""

    if exc_type == "PyBotSecurityError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}{message}",
            "lineno": lineno,
            "error_topic": "security",
        }
    if exc_type == "PyBotLoopLimitError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": (
                f"{line_prefix}循环运行步数超过安全上限，看起来写成了死循环！"
                "检查一下 while 条件是否会在某个时刻变成 False，或者有没有漏写 break / 变量递增。"
            ),
            "lineno": lineno,
            "error_topic": "loops",
        }
    if exc_type == "PyBotActionLimitError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}机器人动作步数超出本关安全上限，可能陷入了原地来回绕圈。",
            "lineno": lineno,
            "error_topic": "loops",
        }
    if exc_type == "PyBotCollisionError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}哎呀撞上障碍或走出工坊边界了！可以先用 front_is_clear() 探路或 turn_left()/turn_right() 转向。",
            "lineno": lineno,
            "error_topic": "conditionals",
        }
    if exc_type == "PyBotEnergyError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}星核电量耗尽啦！记得关注 get_energy()，在低电量时停机或踩到充电桩调用 charge()。",
            "lineno": lineno,
            "error_topic": "loops",
        }
    if exc_type == "PyBotActionError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}{message}",
            "lineno": lineno,
            "error_topic": "variables_fstring",
        }
    if exc_type == "IndentationError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}缩进没有对齐！Python 靠每行前面的空格区分代码块，if / for / def 冒号下一行要统一缩进 4 个空格。",
            "lineno": lineno,
            "error_topic": "loops",
        }
    if exc_type == "SyntaxError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}语法格式有小笔误（常见原因：忘了英文冒号 :、括号/引号没配对，或者误打了中文符号）。",
            "lineno": lineno,
            "error_topic": "variables_fstring",
        }
    if exc_type == "NameError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}找不到这个名字（{message}）。检查变量名或函数名是不是拼错了，或者字符串忘了加引号。",
            "lineno": lineno,
            "error_topic": "variables_fstring",
        }
    if exc_type == "KeyError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}字典里没有这个键 {message}！不确定键存不存在时，推荐用 字典.get('键名', 默认值) 更安全。",
            "lineno": lineno,
            "error_topic": "list_dict",
        }
    if exc_type == "IndexError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}列表下标越界啦！记住 Python 列表从 0 开始数，长度是 n 时最大下标是 n - 1。",
            "lineno": lineno,
            "error_topic": "list_dict",
        }
    if exc_type == "TypeError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}数据类型对不上（{message}）。比如把数字和字符串直接相加，或者传给函数的参数数量不对。",
            "lineno": lineno,
            "error_topic": "functions",
        }
    if exc_type == "JSONDecodeError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}JSON 解析失败（数据包里混入了残缺格式）！请用 try ... except json.JSONDecodeError 把坏包安全跳过。",
            "lineno": lineno,
            "error_topic": "json_try_except",
        }
    if exc_type == "TimeoutError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}传感器读取超时未捕获！用 try ... except TimeoutError 包住调用并进行重试或兜底。",
            "lineno": lineno,
            "error_topic": "json_try_except",
        }
    if exc_type == "RecursionError":
        return {
            "type": exc_type,
            "raw_message": message,
            "friendly_zh": f"{line_prefix}函数递归层数太深了（自己无限调用自己），请检查递归终止条件。",
            "lineno": lineno,
            "error_topic": "functions",
        }

    return {
        "type": exc_type,
        "raw_message": message,
        "friendly_zh": f"{line_prefix}运行出错（{exc_type}）：{message}",
        "lineno": lineno,
        "error_topic": "variables_fstring",
    }


# ---------------------------------------------------------------------------
# Safe bounded locals serializer (never executes arbitrary custom __repr__)
# ---------------------------------------------------------------------------

_SKIP_LOCAL_TYPES = (
    types.ModuleType,
    types.SimpleNamespace,
    types.FunctionType,
    types.BuiltinFunctionType,
    type,
)

_SAFE_BUILTINS_REPR_TYPES = (int, float, str, bool, type(None), list, tuple, dict, set)

_BOUNDED_REPR = reprlib.Repr()
_BOUNDED_REPR.maxlevel = 2
_BOUNDED_REPR.maxlist = 6
_BOUNDED_REPR.maxtuple = 6
_BOUNDED_REPR.maxdict = 6
_BOUNDED_REPR.maxset = 6
_BOUNDED_REPR.maxstring = 80
_BOUNDED_REPR.maxother = 80


def _safe_repr(value: Any, max_len: int = 120) -> str:
    if not isinstance(value, _SAFE_BUILTINS_REPR_TYPES):
        return f"<{type(value).__name__} 对象>"
    try:
        text = _BOUNDED_REPR.repr(value)
    except PyBotError:
        raise
    except Exception:
        text = f"<{type(value).__name__}>"
    if len(text) > max_len:
        return text[: max_len - 3] + "..."
    return text


def _snapshot_locals(frame_locals: dict[str, Any], injected_names: set[str]) -> dict[str, str]:
    result: dict[str, str] = {}
    for key, val in frame_locals.items():
        if key.startswith("_") or key in injected_names:
            continue
        if isinstance(val, _SKIP_LOCAL_TYPES):
            continue
        result[key] = _safe_repr(val)
        if len(result) >= 16:
            break
    return result


# ---------------------------------------------------------------------------
# World simulation & execution engine
# ---------------------------------------------------------------------------


def _safe_pow(base: Any, exp: Any, mod: Any = None) -> Any:
    if isinstance(exp, (int, float)) and abs(exp) > 1000:
        raise PyBotSecurityError("沙箱安全拦截：乘方指数过大（上限 1000）")
    if isinstance(base, (int, float)) and isinstance(exp, (int, float)):
        if abs(base) > 10**6 and exp > 6:
            raise PyBotSecurityError("沙箱安全拦截：乘方结果超出安全数值范围")
    return pow(base, exp) if mod is None else pow(base, exp, mod)


def _safe_iter(obj: Any, *extra: Any) -> Any:
    if extra:
        raise PyBotSecurityError("沙箱安全拦截：不支持双参数 iter(callable, sentinel)")
    return iter(obj)


def _build_safe_builtins(custom_print: Any, safe_import: Any) -> dict[str, Any]:
    return {
        "__build_class__": __build_class__,
        "__import__": safe_import,
        "abs": abs,
        "all": all,
        "any": any,
        "bool": bool,
        "chr": chr,
        "dict": dict,
        "enumerate": enumerate,
        "filter": filter,
        "float": float,
        "int": int,
        "isinstance": isinstance,
        "issubclass": issubclass,
        "iter": _safe_iter,
        "len": len,
        "list": list,
        "map": map,
        "max": max,
        "min": min,
        "next": next,
        "object": object,
        "ord": ord,
        "pow": _safe_pow,
        "print": custom_print,
        "range": range,
        "repr": _safe_repr,
        "reversed": reversed,
        "round": round,
        "set": set,
        "slice": slice,
        "sorted": sorted,
        "str": str,
        "sum": sum,
        "super": super,
        "tuple": tuple,
        "type": type,
        "zip": zip,
        # Standard exceptions
        "Exception": Exception,
        "ValueError": ValueError,
        "TypeError": TypeError,
        "KeyError": KeyError,
        "IndexError": IndexError,
        "ZeroDivisionError": ZeroDivisionError,
        "TimeoutError": TimeoutError,
        "RuntimeError": RuntimeError,
        "StopIteration": StopIteration,
        "AssertionError": AssertionError,
        "AttributeError": AttributeError,
    }


def _contains_output(text: str, target: str) -> bool:
    # Match a complete English token, while allowing surrounding Chinese text.
    if re.fullmatch(r"[A-Za-z_]+", target):
        return re.search(r"\b" + re.escape(target) + r"\b", text, re.ASCII) is not None
    if target and target[-1].isdigit():
        start = r"(?<![\d.+-])" if target[0].isdigit() else ""
        return re.search(start + re.escape(target) + r"(?!\d|\.\d|[Ee][+-]?\d)", text) is not None
    return target in text


def _same_typed_value(actual: Any, expected: Any) -> bool:
    if type(actual) is not type(expected):
        if isinstance(actual, bool) or isinstance(expected, bool):
            return False
        if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
            return actual == expected
        return False
    if isinstance(actual, list):
        return len(actual) == len(expected) and all(
            _same_typed_value(a, b) for a, b in zip(actual, expected)
        )
    if isinstance(actual, dict):
        return actual.keys() == expected.keys() and all(
            _same_typed_value(actual[k], expected[k]) for k in expected
        )
    return actual == expected


def _parse_list_literal(candidate: str) -> list[Any] | None:
    for parser in (ast.literal_eval, json.loads):
        try:
            parsed = parser(candidate)
        except (ValueError, SyntaxError, TypeError, RecursionError, MemoryError):
            continue
        if isinstance(parsed, list):
            return parsed
    return None


def _parse_trailing_list(text: str, *, max_attempts: int = 16) -> list[Any] | None:
    stripped = text.strip()
    if not stripped.endswith("]"):
        return None
    # Scan '[' left-to-right (capped at max_attempts to prevent O(N^2) DoS) so an
    # outer list like '[1, [85, 60]]' is parsed as a whole rather than falsely
    # matching an inner sub-list, while prefixed prints such as '高能: [85, 60]'
    # still extract the trailing list cleanly.
    pos = stripped.find("[")
    attempts = 0
    while pos != -1 and attempts < max_attempts:
        attempts += 1
        parsed = _parse_list_literal(stripped[pos:])
        if parsed is not None:
            return parsed
        pos = stripped.find("[", pos + 1)
    return None


def _matches_list_output(lines: list[str], expected: Any) -> bool:
    if not isinstance(expected, list):
        return False
    for line in lines:
        actual = _parse_trailing_list(line)
        if actual is not None and _same_typed_value(actual, expected):
            return True
    if len(lines) > 1:
        joined = "\n".join(lines).strip()
        if joined.startswith("[") and joined.endswith("]"):
            actual = _parse_list_literal(joined)
            if actual is not None and _same_typed_value(actual, expected):
                return True
    return False


def _matches_json_output(lines: list[str], expected: Any) -> bool:
    # Compare parsed values independent of indentation and key order. Keep true distinct from 1.
    expected_json = json.dumps(expected, sort_keys=True)
    for value in [*lines, "\n".join(lines)]:
        try:
            actual = json.loads(value)
            if json.dumps(actual, sort_keys=True) == expected_json:
                return True
        except (ValueError, RecursionError):
            continue
    return False


def _goal_feedback(gtype: str, state: dict[str, Any]) -> str | None:
    """Explain observed results without regrading or exposing expected answers."""
    if gtype in {"stdout_contains", "stdout_list", "stdout_json"}:
        lines = state["printed"]
        if not lines:
            return "没有 print() 输出。检查打印语句是否执行了。"
        last = lines[-1]
        shown = json.dumps(last[:64] + ("…" if len(last) > 64 else ""), ensure_ascii=False)
        if gtype == "stdout_json":
            check = "检查 JSON 格式以及实际打印的值。"
        elif gtype == "stdout_list":
            check = "请直接 print(...) 打印结果列表，并核对元素顺序和数值。"
        else:
            check = "核对 print() 输出的内容。"
        return f"最后一条输出：{shown}。{check}"
    if gtype == "collect_all":
        count = len(state["collected"])
        total = count + len(state["crystals"])
        if total:
            on_crystal = any(
                (c["x"], c["y"]) == (state["bot"]["x"], state["bot"]["y"])
                for c in state["crystals"]
            )
            action = "已站在晶石上，试试 collect()。" if on_crystal else "到晶石所在格后再调用 collect()。"
            return f"已采集 {count}/{total} 颗晶石。{action}"
    if gtype == "repair_all":
        done, remaining = len(state["repaired"]), len(state["brokenNodes"])
        if done + remaining:
            return f"已修复 {done}/{done + remaining} 处故障。检查是否在故障节点所在格执行了修复。"
    if gtype == "reach":
        bot = state["bot"]
        return f"机器人停在 ({bot['x']}, {bot['y']})。对照目标坐标检查转向和步数。"
    if gtype == "energy_min":
        return f"结束电量 {state['bot']['energy']}%。检查停下前是否执行了充电。"
    if gtype == "signals_applied_min":
        return f"已执行 {state['signals_applied']} 条指令。检查合法指令是否都进入了执行分支。"
    if gtype == "stream_min_events":
        return f"实际发出 {len(state['stream_events'])} 条事件。检查哪些数据没有被 yield 送出。"
    if gtype == "tools_executed_min":
        return f"实际执行 {state['tools_executed']} 次工具调用。检查合法调用是否被漏掉。"
    if gtype == "delivered":
        return f"已交付 {sum(state['delivered'].values())} 件物料。核对配货的种类和数量。"
    if gtype == "submitted_orders_ids":
        return f"已提交 {len(state['submitted_orders_ids'])} 条工单。核对筛选结果和提交顺序。"
    if gtype == "sensor_reports":
        return f"已上报 {len(state['sensor_reports'])} 个传感器。核对读数和异常时的兜底值。"
    if gtype == "crates_routed":
        return f"已分流 {len(state['routed_crates'])} 个货箱。核对每个货箱的放行结果。"
    if gtype == "prompt_valid":
        return "没有通过校验的消息。检查是否调用了 submit_prompt()，以及是否包含 system 和 user 两种角色。"
    if gtype in {"say_contains", "say_exact"}:
        return "没有检测到目标里的消息。检查消息发出的位置和内容。"
    return None


def _evaluate_goals(
    goals: list[dict[str, Any]], state: dict[str, Any], *, include_feedback: bool = False
) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    for goal in goals:
        gtype = goal.get("type", "")
        passed = False

        if gtype == "reach":
            passed = (
                state["bot"]["x"] == goal.get("x")
                and state["bot"]["y"] == goal.get("y")
            )
        elif gtype == "collect_all":
            passed = len(state["crystals"]) == 0 and len(state["collected"]) > 0
        elif gtype == "collect_count":
            passed = len(state["collected"]) >= int(goal.get("count", 1))
        elif gtype == "collect_ids":
            expected_ids = list(goal.get("ids", []))
            collected_ids = [c["id"] for c in state["collected"]]
            passed = all(eid in collected_ids for eid in expected_ids)
        elif gtype == "repair_all":
            passed = len(state["brokenNodes"]) == 0 and len(state["repaired"]) > 0
        elif gtype == "repair_count":
            passed = len(state["repaired"]) >= int(goal.get("count", 1))
        elif gtype == "say_contains":
            substrings = goal.get("substrings")
            if substrings is None:
                substrings = [goal.get("substring", "")]
            all_said = "\n".join(state["speeches"] + state["stdout"])
            passed = all(str(s) in all_said for s in substrings)
        elif gtype == "stdout_contains":
            substrings = goal.get("substrings")
            if substrings is None:
                substrings = [goal.get("substring", "")]
            all_out = "\n".join(state["printed"])
            if goal.get("ignoreCase") is True:
                all_out = all_out.casefold()
                substrings = [str(s).casefold() for s in substrings]
            passed = all(_contains_output(all_out, str(s)) for s in substrings)
        elif gtype == "stdout_list":
            passed = "expected" in goal and _matches_list_output(
                state["printed"], goal.get("expected")
            )
        elif gtype == "stdout_json":
            passed = "expected" in goal and _matches_json_output(
                state["printed"], goal.get("expected")
            )
        elif gtype == "say_exact":
            passed = str(goal.get("text", "")) in state["speeches"]
        elif gtype == "energy_min":
            passed = state["bot"]["energy"] >= int(goal.get("min", 1))
        elif gtype == "delivered":
            expected = goal.get("expected", {})
            passed = all(
                state["delivered"].get(k, 0) >= int(v) for k, v in expected.items()
            )
        elif gtype == "submitted_orders_ids":
            expected_ids = list(goal.get("expectedIds", []))
            passed = state["submitted_orders_ids"] == expected_ids
        elif gtype == "signals_applied_min":
            passed = state["signals_applied"] >= int(goal.get("count", 1))
        elif gtype == "sensor_reports":
            expected = goal.get("expected", {})
            passed = all(
                str(state["sensor_reports"].get(k)) == str(v)
                for k, v in expected.items()
            )
        elif gtype == "crates_routed":
            expected = goal.get("expected", {})
            passed = all(
                state["routed_crates"].get(k) is bool(v)
                for k, v in expected.items()
            )
        elif gtype == "stream_min_events":
            passed = len(state["stream_events"]) >= int(goal.get("count", 1))
        elif gtype == "prompt_valid":
            passed = bool(state["prompt_valid"])
        elif gtype == "tools_executed_min":
            passed = state["tools_executed"] >= int(goal.get("count", 1))

        result = {
            "id": goal.get("id", gtype),
            "label": goal.get("label", gtype),
            "passed": bool(passed),
        }
        if include_feedback and not passed:
            feedback = _goal_feedback(gtype, state)
            if feedback:
                result["feedback"] = feedback
        results.append(result)
    return results


def run_level(
    level: dict[str, Any],
    user_code: str,
    max_ticks: int = 2000,
    max_actions: int = 300,
    max_frames: int = 400,
) -> dict[str, Any]:
    """Execute user Python code safely against a PyBot Quest level spec.

    Returns a JSON-serializable execution trace and grading result.
    """
    grid = level.get("grid") or {}
    width = int(grid.get("width", 6))
    height = int(grid.get("height", 6))
    walls = {(int(w[0]), int(w[1])) for w in (grid.get("walls") or [])}
    bot_start = level.get("botStart") or {"x": 0, "y": 0, "dir": "E", "energy": 100}
    entities = copy.deepcopy(level.get("entities") or {})
    scenario = copy.deepcopy(level.get("scenarioData") or {})
    goals = level.get("goals") or []
    star_rule = level.get("starRule") or {}

    state: dict[str, Any] = {
        "bot": {
            "x": int(bot_start.get("x", 0)),
            "y": int(bot_start.get("y", 0)),
            "dir": str(bot_start.get("dir", "E")),
            "energy": int(bot_start.get("energy", 100)),
        },
        "crystals": list(entities.get("crystals") or []),
        "brokenNodes": list(entities.get("brokenNodes") or []),
        "chargers": list(entities.get("chargers") or []),
        "beacons": list(entities.get("beacons") or []),
        "collected": [],
        "repaired": [],
        "speeches": [],
        "stdout": [],
        "printed": [],  # Exclude the [PyBot] speech prefix from print exercises.
        "stdout_chars": 0,
        "stock": copy.deepcopy(scenario.get("stock") or {}),
        "delivered": {},
        "submitted_orders_ids": [],
        "signals_applied": 0,
        "sensor_cursors": {},
        "sensor_reports": {},
        "routed_crates": {},
        "stream_events": [],
        "prompt_valid": False,
        "tools_executed": 0,
    }

    frames: list[dict[str, Any]] = []
    tick_count = 0
    action_count = 0
    current_line = 1
    latest_locals: dict[str, str] = {}
    safe_modules = _build_safe_modules()

    def _bot_snapshot() -> dict[str, Any]:
        return {
            "x": state["bot"]["x"],
            "y": state["bot"]["y"],
            "dir": state["bot"]["dir"],
            "energy": state["bot"]["energy"],
            "collected": [c["id"] for c in state["collected"]],
            "repaired": [n["id"] for n in state["repaired"]],
        }

    # Reserve tail slots so important action / finish / error frames are never dropped
    line_frame_soft_cap = max(20, max_frames - 30)

    def _push_frame(
        action: str,
        line: int | None = None,
        world_delta: dict[str, Any] | None = None,
        stdout_line: str | None = None,
        speech: str | None = None,
        force: bool = False,
    ) -> None:
        if not force:
            if action == "line" and len(frames) >= line_frame_soft_cap:
                return
            if len(frames) >= max_frames - 2:
                return
        frames.append(
            {
                "step": len(frames),
                "line": line if line is not None else current_line,
                "action": action,
                "bot": _bot_snapshot(),
                "world_delta": world_delta,
                "locals": dict(latest_locals),
                "stdout": stdout_line,
                "speech": speech,
            }
        )

    _push_frame("start", line=1, force=True)

    # Step 1: Parse, safety-check, extract badges, and instrument loops/comprehensions/pow
    try:
        instrumented_ast, badges = validate_and_instrument_code(
            user_code, max_ticks=max_ticks
        )
        compiled = compile(instrumented_ast, "<user_code>", "exec")
    except SyntaxError as exc:
        err = translate_python_error(type(exc).__name__, str(exc.msg), exc.lineno)
        return {
            "ok": False,
            "passed": False,
            "stars": 0,
            "star_tip": "",
            "syntax_badges": {},
            "checks": _evaluate_goals(goals, state),
            "frames": frames,
            "action_count": action_count,
            "final_state": _bot_snapshot(),
            "stdout": state["stdout"],
            "error": err,
        }
    except PyBotSecurityError as exc:
        err = translate_python_error("PyBotSecurityError", str(exc), None)
        return {
            "ok": False,
            "passed": False,
            "stars": 0,
            "star_tip": "",
            "syntax_badges": {},
            "checks": _evaluate_goals(goals, state),
            "frames": frames,
            "action_count": action_count,
            "final_state": _bot_snapshot(),
            "stdout": state["stdout"],
            "error": err,
        }

    def _count_action() -> None:
        nonlocal action_count
        action_count += 1
        if action_count > max_actions:
            raise PyBotActionLimitError(f"动作步数超过上限 {max_actions}")

    def _pybot_tick(lineno: int) -> None:
        nonlocal tick_count, current_line
        current_line = lineno
        tick_count += 1
        if tick_count > max_ticks:
            raise PyBotLoopLimitError(f"循环步数超过上限 {max_ticks}")

    def _pybot_tick_expr(lineno: int) -> bool:
        _pybot_tick(lineno)
        return True

    # ---------------- Bot & Workshop Runtime APIs ----------------

    def _in_bounds(x: int, y: int) -> bool:
        return 0 <= x < width and 0 <= y < height

    def move(steps: int = 1) -> tuple[int, int]:
        if isinstance(steps, bool) or not isinstance(steps, int) or steps < 0:
            raise PyBotActionError("move(steps) 的步数必须是非负整数")
        energy_cost = int(scenario.get("moveCost", 2))
        for _ in range(steps):
            _count_action()
            if state["bot"]["energy"] < energy_cost:
                raise PyBotEnergyError("电量不足，无法继续移动")
            dx, dy = DIR_DELTAS[state["bot"]["dir"]]
            nx, ny = state["bot"]["x"] + dx, state["bot"]["y"] + dy
            if not _in_bounds(nx, ny) or (nx, ny) in walls:
                raise PyBotCollisionError(f"前方坐标 ({nx}, {ny}) 是障碍或边界")
            state["bot"]["x"] = nx
            state["bot"]["y"] = ny
            state["bot"]["energy"] = max(0, state["bot"]["energy"] - energy_cost)
            _push_frame("move")
        return (state["bot"]["x"], state["bot"]["y"])

    def turn_left() -> str:
        _count_action()
        idx = DIRECTIONS.index(state["bot"]["dir"])
        state["bot"]["dir"] = DIRECTIONS[(idx - 1) % 4]
        _push_frame("turn_left")
        return state["bot"]["dir"]

    def turn_right() -> str:
        _count_action()
        idx = DIRECTIONS.index(state["bot"]["dir"])
        state["bot"]["dir"] = DIRECTIONS[(idx + 1) % 4]
        _push_frame("turn_right")
        return state["bot"]["dir"]

    def front_is_clear() -> bool:
        dx, dy = DIR_DELTAS[state["bot"]["dir"]]
        nx, ny = state["bot"]["x"] + dx, state["bot"]["y"] + dy
        return _in_bounds(nx, ny) and (nx, ny) not in walls

    def front_is_wall() -> bool:
        dx, dy = DIR_DELTAS[state["bot"]["dir"]]
        nx, ny = state["bot"]["x"] + dx, state["bot"]["y"] + dy
        return _in_bounds(nx, ny) and (nx, ny) in walls

    def _tile_info(x: int, y: int) -> dict[str, Any]:
        if not _in_bounds(x, y):
            return {"type": "boundary"}
        if (x, y) in walls:
            return {"type": "wall"}
        for c in state["crystals"]:
            if c["x"] == x and c["y"] == y:
                return {"type": "crystal", **c}
        for n in state["brokenNodes"]:
            if n["x"] == x and n["y"] == y:
                return {"type": "broken_node", **n}
        for ch in state["chargers"]:
            if ch["x"] == x and ch["y"] == y:
                return {"type": "charger", **ch}
        return {"type": "empty"}

    def scan() -> dict[str, Any]:
        dx, dy = DIR_DELTAS[state["bot"]["dir"]]
        here = _tile_info(state["bot"]["x"], state["bot"]["y"])
        front = _tile_info(state["bot"]["x"] + dx, state["bot"]["y"] + dy)
        return {
            "here": here["type"],
            "here_detail": here,
            "front": front["type"],
            "front_detail": front,
            "pos": [state["bot"]["x"], state["bot"]["y"]],
            "dir": state["bot"]["dir"],
            "energy": state["bot"]["energy"],
            "broken_code": here.get("code") or front.get("code"),
        }

    def scan_all() -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for c in state["crystals"]:
            items.append({"type": "crystal", **copy.deepcopy(c)})
        for n in state["brokenNodes"]:
            items.append({"type": "broken_node", **copy.deepcopy(n)})
        return items

    def collect() -> dict[str, Any]:
        _count_action()
        bx, by = state["bot"]["x"], state["bot"]["y"]
        for idx, c in enumerate(state["crystals"]):
            if c["x"] == bx and c["y"] == by:
                item = state["crystals"].pop(idx)
                state["collected"].append(item)
                _push_frame(
                    "collect",
                    world_delta={"collectedCrystalId": item["id"], "x": bx, "y": by},
                    speech=f"+晶石 {item['id']}",
                )
                return copy.deepcopy(item)
        raise PyBotActionError(f"当前位置 ({bx}, {by}) 没有可采集的能量晶石")

    def repair(action_code: str | None = None) -> dict[str, Any]:
        _count_action()
        bx, by = state["bot"]["x"], state["bot"]["y"]
        for idx, n in enumerate(state["brokenNodes"]):
            if n["x"] == bx and n["y"] == by:
                required_action = n.get("requiredAction")
                if required_action and action_code != required_action:
                    raise PyBotActionError(
                        f"节点 {n['id']} 维修方案不匹配：需要 '{required_action}'，收到 '{action_code}'"
                    )
                node = state["brokenNodes"].pop(idx)
                state["repaired"].append(node)
                _push_frame(
                    "repair",
                    world_delta={"repairedNodeId": node["id"], "x": bx, "y": by},
                    speech=f"已修复 {node['id']}",
                )
                return copy.deepcopy(node)
        raise PyBotActionError(f"当前位置 ({bx}, {by}) 没有需要修复的故障节点")

    def charge() -> int:
        _count_action()
        bx, by = state["bot"]["x"], state["bot"]["y"]
        if any(ch["x"] == bx and ch["y"] == by for ch in state["chargers"]):
            state["bot"]["energy"] = 100
            _push_frame("charge", speech="充电 100%")
            return 100
        raise PyBotActionError(f"当前位置 ({bx}, {by}) 没有充电桩")

    def say(text: Any) -> str:
        _count_action()
        msg = str(text)[:300]
        state["speeches"].append(msg)
        if len(state["stdout"]) < 200:
            state["stdout"].append(f"[PyBot] {msg}")
        _push_frame("say", stdout_line=f"[PyBot] {msg}", speech=msg[:40])
        return msg

    def get_pos() -> tuple[int, int]:
        return (state["bot"]["x"], state["bot"]["y"])

    def get_energy() -> int:
        return state["bot"]["energy"]

    def get_stock() -> dict[str, int]:
        return state["stock"]

    def deliver(item: str, count: int = 1) -> dict[str, int]:
        _count_action()
        if isinstance(count, bool) or not isinstance(count, int) or count <= 0:
            raise PyBotActionError("deliver() 数量必须是正整数")
        avail = int(state["stock"].get(item, 0))
        if avail < count:
            raise PyBotActionError(f"仓库 '{item}' 库存不足（当前 {avail}，需要 {count}）")
        state["stock"][item] = avail - count
        state["delivered"][item] = state["delivered"].get(item, 0) + count
        _push_frame(
            "deliver",
            world_delta={"delivered": {item: count}},
            speech=f"配货 {item}×{count}",
        )
        return copy.deepcopy(state["delivered"])

    def get_orders() -> list[dict[str, Any]]:
        return copy.deepcopy(scenario.get("orders", []))

    def submit_orders(items: list[Any]) -> int:
        _count_action()
        ids: list[str] = []
        for it in items:
            if isinstance(it, dict) and "id" in it:
                ids.append(str(it["id"]))
            else:
                ids.append(str(it))
        state["submitted_orders_ids"] = ids
        _push_frame("submit", speech=f"提交 {len(ids)} 笔工单")
        return len(ids)

    def get_signal_packets() -> list[str]:
        return copy.deepcopy(scenario.get("signalPackets", []))

    def apply_signal(cmd: dict[str, Any]) -> str:
        if not isinstance(cmd, dict) or "action" not in cmd:
            raise PyBotActionError("信号包格式必须包含 'action' 字段")
        act = cmd["action"]
        if act == "move":
            move(int(cmd.get("steps", 1)))
        elif act == "turn_left":
            turn_left()
        elif act == "turn_right":
            turn_right()
        elif act == "collect":
            collect()
        elif act == "repair":
            repair(cmd.get("code"))
        elif act == "say":
            say(cmd.get("text", ""))
        else:
            raise PyBotActionError(f"不支持的信号指令：{act}")
        state["signals_applied"] += 1
        return str(act)

    def read_sensor(beacon_id: str) -> str:
        _count_action()
        beacons_map = scenario.get("beacons", {})
        if beacon_id not in beacons_map:
            raise KeyError(beacon_id)
        seq = beacons_map[beacon_id]
        idx = state["sensor_cursors"].get(beacon_id, 0)
        state["sensor_cursors"][beacon_id] = idx + 1
        val = seq[min(idx, len(seq) - 1)]
        if val == "TIMEOUT":
            _push_frame("sensor_timeout", speech=f"{beacon_id} 超时!")
            raise TimeoutError(f"信标 {beacon_id} 第 {idx + 1} 次读取超时")
        _push_frame("sensor_ok", speech=f"{beacon_id}={val}")
        return str(val)

    def report_sensor(beacon_id: str, value: Any) -> None:
        _count_action()
        state["sensor_reports"][str(beacon_id)] = str(value)
        _push_frame(
            "report",
            world_delta={"beaconId": str(beacon_id), "value": str(value)},
            speech=f"上报 {beacon_id}:{value}",
        )

    def get_crates() -> list[dict[str, Any]]:
        return copy.deepcopy(scenario.get("crates", []))

    def route_crate(crate_id: str, accepted: bool) -> None:
        _count_action()
        state["routed_crates"][str(crate_id)] = bool(accepted)
        tag = "放行" if accepted else "拦截"
        _push_frame(
            "route_crate",
            world_delta={"crateId": str(crate_id), "accepted": bool(accepted)},
            speech=f"{crate_id} -> {tag}",
        )

    def stream_report(gen: Any) -> list[Any]:
        if not isinstance(gen, types.GeneratorType):
            raise PyBotActionError("stream_report() 需要传入一个用 yield 定义的生成器对象！")
        collected: list[Any] = []
        for event in gen:
            _count_action()
            collected.append(event)
            state["stream_events"].append(event)
            _push_frame(
                "stream",
                world_delta={"streamEvent": _safe_repr(event, 80)},
                speech=f"流帧 #{len(collected)}",
            )
        return collected

    def get_manual_docs() -> list[dict[str, Any]]:
        return copy.deepcopy(scenario.get("manualDocs", []))

    def submit_prompt(messages: list[dict[str, Any]]) -> dict[str, Any]:
        _count_action()
        if not isinstance(messages, list) or len(messages) < 2:
            raise PyBotActionError("messages 必须是包含 system 和 user 两条消息的列表")
        roles = [m.get("role") for m in messages if isinstance(m, dict)]
        if "system" not in roles or "user" not in roles:
            raise PyBotActionError("messages 中必须同时包含 role='system' 和 role='user'")
        combined = "\n".join(str(m.get("content", "")) for m in messages if isinstance(m, dict))
        spec = scenario.get("promptSpec", {})
        required_terms = spec.get("requiredTerms", [])
        missing = [t for t in required_terms if str(t) not in combined]
        if missing:
            raise PyBotActionError(f"Prompt 缺少关键信息：{', '.join(missing)}")
        state["prompt_valid"] = True
        _push_frame("prompt_ok", speech="Prompt 已通过校验!")
        for step_cmd in spec.get("autoDispatch", []):
            apply_signal(step_cmd)
        return {"ok": True, "dispatched": len(spec.get("autoDispatch", []))}

    def get_tool_plan_json() -> str:
        return str(scenario.get("toolPlanJson", "[]"))

    def execute_tool_plan(plan: list[dict[str, Any]]) -> list[str]:
        if not isinstance(plan, list):
            raise PyBotActionError("工具计划 plan 必须是列表")
        allowed_tools = {"move", "turn_left", "turn_right", "collect", "repair", "say"}
        executed: list[str] = []
        for call in plan:
            if not isinstance(call, dict):
                continue
            tool = call.get("tool")
            args = call.get("args") or {}
            if tool not in allowed_tools or not isinstance(args, dict):
                continue
            if tool == "move":
                move(int(args.get("steps", 1)))
            elif tool == "turn_left":
                turn_left()
            elif tool == "turn_right":
                turn_right()
            elif tool == "collect":
                collect()
            elif tool == "repair":
                repair(args.get("action_code"))
            elif tool == "say":
                say(args.get("text", ""))
            state["tools_executed"] += 1
            executed.append(str(tool))
        return executed

    def _custom_print(*args: Any, **kwargs: Any) -> None:
        sep = str(kwargs.get("sep", " "))
        line = sep.join(str(a)[:300] for a in args)[:500]
        if len(state["stdout"]) < 200 and state["stdout_chars"] < 16000:
            state["stdout"].append(line)
            state["printed"].append(line)
            state["stdout_chars"] += len(line)
        _push_frame("print", stdout_line=line, speech=line[:32])

    def _safe_import(
        name: str,
        globals_dict: Any = None,
        locals_dict: Any = None,
        fromlist: Any = (),
        level: int = 0,
    ) -> Any:
        _ = (globals_dict, locals_dict, fromlist, level)
        root_mod = name.split(".")[0]
        if root_mod not in safe_modules:
            raise PyBotSecurityError(f"沙箱安全拦截：不允许导入模块 '{name}'")
        return safe_modules[root_mod]

    user_globals: dict[str, Any] = {
        "__builtins__": _build_safe_builtins(_custom_print, _safe_import),
        "__name__": "__main__",
        "_pybot_tick": _pybot_tick,
        "_pybot_tick_expr": _pybot_tick_expr,
        "_pybot_pow": _safe_pow,
        # Core Bot APIs
        "move": move,
        "turn_left": turn_left,
        "turn_right": turn_right,
        "front_is_clear": front_is_clear,
        "front_is_wall": front_is_wall,
        "scan": scan,
        "scan_all": scan_all,
        "collect": collect,
        "repair": repair,
        "charge": charge,
        "say": say,
        "get_pos": get_pos,
        "get_energy": get_energy,
        # Ch 5-10 Workshop & AI Dev APIs
        "get_stock": get_stock,
        "deliver": deliver,
        "get_orders": get_orders,
        "submit_orders": submit_orders,
        "get_signal_packets": get_signal_packets,
        "apply_signal": apply_signal,
        "read_sensor": read_sensor,
        "report_sensor": report_sensor,
        "get_crates": get_crates,
        "route_crate": route_crate,
        "stream_report": stream_report,
        "get_manual_docs": get_manual_docs,
        "submit_prompt": submit_prompt,
        "get_tool_plan_json": get_tool_plan_json,
        "execute_tool_plan": execute_tool_plan,
        # Pre-injected minimal safe namespaces (zero .sys/.codecs/.enum leaks)
        "json": safe_modules["json"],
        "math": safe_modules["math"],
        "re": safe_modules["re"],
    }
    injected_names = set(user_globals.keys())

    def _tracer(frame: types.FrameType, event: str, arg: Any) -> Any:
        nonlocal current_line, latest_locals
        if frame.f_code.co_filename != "<user_code>":
            return None
        if event == "line":
            current_line = frame.f_lineno
            latest_locals = _snapshot_locals(frame.f_locals, injected_names)
            _push_frame("line", line=current_line)
        elif event == "return":
            latest_locals = _snapshot_locals(frame.f_locals, injected_names)
        return _tracer

    error_info: dict[str, Any] | None = None
    prev_trace = sys.gettrace()
    try:
        sys.settrace(_tracer)
        exec(compiled, user_globals, user_globals)
        latest_locals = _snapshot_locals(user_globals, injected_names)
        _push_frame("finish", line=current_line, force=True)
    except Exception as exc:
        tb = exc.__traceback__
        err_line = current_line
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == "<user_code>":
                err_line = tb.tb_lineno
            tb = tb.tb_next
        error_info = translate_python_error(type(exc).__name__, str(exc), err_line)
        _push_frame("error", line=err_line, speech="出错啦!", force=True)
    finally:
        sys.settrace(prev_trace)

    checks = _evaluate_goals(goals, state, include_feedback=error_info is None)
    all_passed = error_info is None and len(checks) > 0 and all(c["passed"] for c in checks)

    stars = 0
    star_tip = ""
    if all_passed:
        required_badge = star_rule.get("requiredBadge")
        if not required_badge or badges.get(required_badge, False):
            stars = 3
            star_tip = "完美通关！已掌握本关核心 Python 语法，点亮满星。"
        else:
            stars = 2
            star_tip = str(
                star_rule.get(
                    "tip",
                    "已通关！试试使用本关推荐的核心语法重构代码，即可点亮 3 星。",
                )
            )

    return {
        "ok": error_info is None,
        "passed": all_passed,
        "stars": stars,
        "star_tip": star_tip,
        "syntax_badges": badges,
        "checks": checks,
        "frames": frames,
        "action_count": action_count,
        "final_state": _bot_snapshot(),
        "stdout": state["stdout"],
        "error": error_info,
    }
