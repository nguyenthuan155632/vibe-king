# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""
Extract Context Provider - abstract interface

Defines the provider interface used by ExtractLoop, supporting two scenarios:
1. SessionExtractContextProvider - extracts memories from session messages
2. ConsolidationExtractContextProvider - periodically consolidates existing memories
"""

from abc import ABC, abstractmethod
from typing import Any, Dict, List

from vibeking.server.identity import RequestContext


class ExtractContextProvider(ABC):
    """Extract Context Provider interface"""

    @abstractmethod
    def instruction(self) -> str:
        """
        Instruction - provider specific, including goal, conversation, etc.

        Returns:
            The full instruction text
        """
        pass

    async def prepare_extraction_messages(self) -> None:
        """
        Prepare extraction-only messages before building the prompt, ranges and ExtractContext.
        """
        return None

    @abstractmethod
    async def prefetch(
        self,
    ) -> List[Dict]:
        """
        Run prefetch

        Args:
            ctx: RequestContext
            viking_fs: VikingFS
            transaction_handle: Transaction handle
            vlm: VLM instance

        Returns:
            List of prefetched tool call messages
        """
        pass

    @abstractmethod
    def get_tools(self) -> List[str]:
        """
        Get the list of available tools

        Returns:
            List of tool names
        """
        pass

    @abstractmethod
    def get_memory_schemas(self, ctx: RequestContext) -> List[Any]:
        """
        Get the participating memory schemas

        Args:
            ctx: RequestContext

        Returns:
            List of participating MemoryTypeSchema objects
        """
        pass
