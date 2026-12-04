from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.deps import (
    IclSelectorDep,
    ModelRouterDep,
    RagServiceDep,
    SettingsDep,
    StorageDep,
)
from app.services.eval_harness import (
    BenchmarkReport,
    StrategyCompareRequest,
    StrategyCompareResponse,
    compare_strategies_live,
    run_rag_and_icl_benchmark,
)

router = APIRouter(prefix="/api/eval", tags=["evaluation"])


@router.get("/benchmark")
async def get_eval_benchmark(
    storage: StorageDep,
    rag: RagServiceDep,
    icl_selector: IclSelectorDep,
    settings: SettingsDep,
    model_router: ModelRouterDep,
) -> BenchmarkReport:
    return await run_rag_and_icl_benchmark(
        storage=storage,
        rag=rag,
        icl_selector=icl_selector,
        settings=settings,
        model_router=model_router,
    )


@router.post("/compare")
async def compare_ai_strategies(
    body: StrategyCompareRequest,
    storage: StorageDep,
    rag: RagServiceDep,
    icl_selector: IclSelectorDep,
    model_router: ModelRouterDep,
) -> StrategyCompareResponse:
    pack = await storage.get_pack(body.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{body.pack_id}' not found.")
    return await compare_strategies_live(
        pack=pack,
        query=body.query,
        speaker=body.speaker,
        rag=rag,
        icl_selector=icl_selector,
        model_router=model_router,
    )
