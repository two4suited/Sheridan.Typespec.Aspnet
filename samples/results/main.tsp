// Compiled so that the .NET tests in test/dotnet/results.Tests can see every response produced.
import "@typespec/http";
import "@typespec/xml";

using Http;
using TypeSpec.Xml;

@service
@useAuth(NoAuth)
namespace Results;

enum Color {
  Red: "red",
  DarkBlue: "dark-blue",
}

@discriminator("kind")
model Pet {
  kind: string;
}

model Cat extends Pet {
  kind: "cat";
}

model Widget {
  name: string;
}

@error
model Problem {
  message: string;
}

@error
model Failure {
  @header contentType: "application/json" | "application/vnd.demo+json";
  @body body: Problem;
}

@route("/out")
interface Out {
  @route("/headers")
  @get
  headers(): {
    @body widget: Widget;
    @header etag: string;
    @header("x-count") count?: int32;
    @header("x-at") at?: utcDateTime;
    @header("x-color") color?: Color;
    @header("x-flag") flag?: boolean;
    @header("x-tags") tags?: string[];
    @header("x-ids") ids?: int32[];
    @header @encode(DateTimeKnownEncoding.unixTimestamp, int64) stamp?: utcDateTime;
    @header location?: url;
    @header("Set-Cookie") cookies?: string[];
  };

  @route("/create")
  @post
  create(@query as: string):
    | {
        @statusCode status: 201;
        @header location: url;
        @body widget: Widget;
      }
    | {
        @statusCode status: 202;
      }
    | {
        @statusCode status: 400;
        @body error: Problem;
      };

  @route("/many")
  @get
  many(@query status: int32):
    | {
        @statusCode status: 200;
        @body widget: Widget;
      }
    | {
        @statusCode status: 201;
        @body widget: Widget;
      }
    | {
        @statusCode status: 202;
        @body widget: Widget;
      }
    | {
        @statusCode status: 204;
      }
    | {
        @statusCode status: 400;
        @body error: Problem;
      }
    | {
        @statusCode status: 401;
      }
    | {
        @statusCode status: 403;
        @body error: Problem;
      }
    | {
        @statusCode status: 404;
      }
    | {
        @statusCode status: 409;
        @body error: Problem;
      }
    | {
        @statusCode status: 418;
      }
    | {
        @statusCode status: 422;
      }
    | {
        @statusCode status: 429;
        @header("retry-after") retry: int32;
      }
    | {
        @statusCode status: 500;
        @body error: Problem;
      }
    | {
        @statusCode status: 503;
        @header contentType: "application/problem+json";
        @body error: Problem;
      };

  @route("/range")
  @get
  range(@query status: int32):
    | Widget
    | {
        @statusCode
        @minValue(400)
        @maxValue(499)
        status: int32;

        @body error: Problem;
      }
    | {
        @statusCode
        @minValue(500)
        @maxValue(599)
        status: int32;
      }
    | Problem;

  @route("/text") @get text(): {
    @header contentType: "text/csv";
    @body rows: string;
  };

  @route("/number") @get number(): {
    @statusCode status: 202;
    @header contentType: "text/plain";
    @body count: int32;
  };

  @route("/bytes") @get bytes(@query status: int32):
    | {
        @header contentType: "image/png";
        @body data: bytes;
      }
    | {
        @statusCode status: 206;
        @header contentType: "application/octet-stream";
        @body data: bytes;
      };

  // Sent as the type the request accepts.
  @route("/kinds") @get kinds(): {
    @header contentType: "application/json" | "application/vnd.demo+json";
    @body widget: Widget;
  };

  @route("/others") @get others(): Widget | Failure;

  @route("/lines") @get lines(): {
    @header contentType: "text/csv" | "text/plain";
    @body rows: string;
  };

  @route("/maybe") @get maybe(@query found: boolean): {
    @body widget?: Widget;
  };

  @route("/echo") @post echo(@header contentType: "text/plain", @body count: int32): int32;

  @route("/color") @get color(@query found: boolean): {
    @header contentType: "application/json";
    @body color?: Color;
  };

  @route("/paint") @post paint(
    @query text: string,
    @header contentType: "text/plain",
    @body count: int32,
  ): {
    @header contentType: "application/xml";
    @body xml: string;
  };

  @route("/pet") @post pet(@body pet: Pet): void;

  @route("/fail") @get fail(): void;

  @route("/double") @post double(@query value: int32): void;

  @route("/broken") @get broken(): Widget;
}

// XML responses, written as the decorators of `@typespec/xml` say.
@nsDeclarations
enum Spaces {
  smp: "http://example.com/schema",
}

@name("XmlBook")
model Book {
  title: string;
}

model Tagged {
  @attribute id: int32;

  @name("renamed")
  title: string;

  note?: string;
}

model Lists {
  colors: string[];

  @unwrapped
  tags: string[];

  @name("AllBooks")
  books: Book[];

  empty: Book[];
}

model WithText {
  @attribute language: string;

  @unwrapped
  content: string;
}

@ns(Spaces.smp)
model Spaced {
  id: int32;

  @ns(Spaces.smp)
  title: string;
}

model Labels {
  metadata: Record<string>;
}

alias XmlBody<T> = {
  @header("content-type") contentType: "application/xml";
  @body body: T;
};

@route("/xml")
interface XmlOut {
  @route("/tagged") @get tagged(): XmlBody<Tagged>;
  @route("/lists") @get lists(): XmlBody<Lists>;
  @route("/text") @get text(): XmlBody<WithText>;
  @route("/spaced") @get spaced(): XmlBody<Spaced>;
  @route("/dictionary") @get dictionary(): XmlBody<Labels>;
}
