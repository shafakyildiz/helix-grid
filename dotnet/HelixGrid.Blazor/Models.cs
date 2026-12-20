using System.Text.Json;

namespace HelixGrid.Blazor;

public sealed record HelixColumn(string Field, string? Header = null, string Type = "text",
    int? Width = null, bool Editable = false, bool Sortable = true, bool Filterable = true);

public sealed record GridSort(string ColId, string Dir);
public sealed record GridRequest(int Start, int End, GridSort[] Sort,
    Dictionary<string, JsonElement> Filters, string QuickFilter);
public sealed record GridPage<TItem>(IReadOnlyList<TItem> Rows, int? Total = null);
public sealed record GridEdit<TItem>(int SourceIndex, string Field, TItem NewRow);
