import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

@service
@useAuth(NoAuth)
namespace Files;

model Png extends File<"image/png"> {}

model Csv extends File<"text/csv", string> {}

@error
model Missing {
  @statusCode status: 404;
  message: string;
}

/** Files of any type. */
@route("/documents")
interface Documents {
  @post
  upload(@query name: string, @bodyRoot file: File): {
    size: int64;
    contentType?: string;
    checksum: int64;
  };

  @get @route("/{name}") download(@path name: string): File | Missing;

  /** Larger than the server takes by default. */
  @post
  @route("/large")
  @maxRequestBodySize(100000000)
  large(@bodyRoot file: File): int64;

  @post
  @route("/small")
  @maxRequestBodySize(10)
  small(@bodyRoot file: File): int64;

  @post @route("/optional") optional(@body file?: File): string;

  @get @route("/generated/{size}") generated(@path size: int64): {
    @statusCode _: 201;
    @header etag: string;
    @body file: File;
  };
}

/** Files of one type. */
@route("/typed")
interface Typed {
  @put @route("/image") image(@bodyRoot image: Png): Png;
  @put @route("/table") table(@bodyRoot table: Csv): Csv;
  /** A list of bytes that is sent as the bytes it holds. */
  @put @route("/raw") raw(
    @header contentType: "application/octet-stream",
    @body data: uint8[],
  ): {
    @header contentType: "application/octet-stream";
    @body data: uint8[];
  };

  /** A file described in JSON, whose contents are held. */
  @post @route("/inline") inline(file: File): File[];
}
