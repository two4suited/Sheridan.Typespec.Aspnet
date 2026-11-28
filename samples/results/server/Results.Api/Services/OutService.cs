// Created once by Sheridan.Typespec.Aspnet. This file is yours to change.

namespace Results.Api.Services;

public class OutService : global::Results.IOutService
{
    public global::System.Threading.Tasks.Task<global::Results.OutHeadersResult> HeadersAsync(
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutCreateResult> CreateAsync(
        string @as,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutManyResult> ManyAsync(
        int status,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutRangeResult> RangeAsync(
        int status,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutTextResult> TextAsync(
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutNumberResult> NumberAsync(
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutBytesResult> BytesAsync(
        int status,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutMaybeResult> MaybeAsync(
        bool found,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutEchoResult> EchoAsync(
        string contentType,
        int count,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutColorResult> ColorAsync(
        bool found,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutPaintResult> PaintAsync(
        string text,
        string contentType,
        int count,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutPetResult> PetAsync(
        global::Results.Pet pet,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutFailResult> FailAsync(
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutDoubleResult> DoubleAsync(
        int value,
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();

    public global::System.Threading.Tasks.Task<global::Results.OutBrokenResult> BrokenAsync(
        global::System.Threading.CancellationToken cancellationToken) =>
        throw new global::System.NotImplementedException();
}
